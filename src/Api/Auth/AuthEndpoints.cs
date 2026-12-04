using System.IdentityModel.Tokens.Jwt;
using System.Net.Mail;
using System.Security.Claims;
using System.Text;
using BudgetWallet2.Api.Configuration;
using BudgetWallet2.Api.Email;
using BudgetWallet2.Data.Domain;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Extensions.Options;

namespace BudgetWallet2.Api.Auth;

/// <summary>Password, email-confirmation and session endpoints under /api/auth.</summary>
public static class AuthEndpoints
{
    /// <summary>
    /// Required on endpoints that rely on the refresh cookie. A cross-site form cannot set custom headers,
    /// so this blocks CSRF against cookie-authenticated calls.
    /// </summary>
    public const string ClientHeader = "X-BW-Client";

    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth");

        group.MapGet("/providers", (ExternalProviders providers) => Results.Ok(new ProvidersResponse(providers.Google, providers.Facebook)));

        group.MapPost("/register", async (
            RegisterRequest request,
            UserManager<ApplicationUser> users,
            IAppEmailSender mail,
            IOptions<AppUrlOptions> urls) =>
        {
            var email = request.Email?.Trim() ?? string.Empty;
            var userName = request.UserName?.Trim() ?? string.Empty;

            if (!IsValidEmail(email))
            {
                return Error(400, "invalid_email", L.T("Podaj poprawny adres email.", "Enter a valid email address."));
            }

            var user = new ApplicationUser
            {
                UserName = userName,
                Email = email,
                DisplayName = userName,
            };

            var result = await users.CreateAsync(user, request.Password ?? string.Empty);
            if (!result.Succeeded)
            {
                if (result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.DuplicateEmail)))
                {
                    // Do not reveal that the address is taken: tell the owner instead.
                    await SendAlreadyRegisteredAsync(email, mail, urls.Value);
                    return Results.Accepted(null, new MessageResponse(RegisteredMessage));
                }

                return Error(400, "registration_failed", MapErrors(result.Errors));
            }

            await SendConfirmationAsync(user, users, mail, urls.Value);
            return Results.Accepted(null, new MessageResponse(RegisteredMessage));
        }).RequireRateLimiting("auth");

        group.MapPost("/confirm-email", async (ConfirmEmailRequest request, UserManager<ApplicationUser> users) =>
        {
            var user = await users.FindByIdAsync(request.UserId.ToString());
            if (user is null)
            {
                return InvalidLink();
            }

            // The token is always verified, even for already confirmed accounts.
            var token = TokenCodec.Decode(request.Token);
            if (token is null)
            {
                return InvalidLink();
            }

            var result = await users.ConfirmEmailAsync(user, token);
            return result.Succeeded
                ? Results.Ok(new MessageResponse(L.T("Adres email został potwierdzony. Możesz się zalogować.", "Your email address is confirmed. You can sign in now.")))
                : InvalidLink();
        });

        group.MapPost("/resend-confirmation", async (
            ResendConfirmationRequest request,
            UserManager<ApplicationUser> users,
            IAppEmailSender mail,
            IOptions<AppUrlOptions> urls) =>
        {
            var user = await users.FindByEmailAsync(request.Email?.Trim() ?? string.Empty);
            if (user is { EmailConfirmed: false })
            {
                await SendConfirmationAsync(user, users, mail, urls.Value);
            }
            // Same answer whether or not the account exists.
            return Results.Accepted(null, new MessageResponse(RegisteredMessage));
        }).RequireRateLimiting("auth");

        group.MapPost("/login", async (
            LoginRequest request,
            UserManager<ApplicationUser> users,
            SessionService sessions,
            HttpContext http,
            CancellationToken ct) =>
        {
            var login = request.Login?.Trim() ?? string.Empty;
            var user = login.Contains('@')
                ? await users.FindByEmailAsync(login)
                : await users.FindByNameAsync(login);

            if (user is null)
            {
                return Error(401, "invalid_credentials", InvalidCredentialsMessage);
            }

            if (await users.IsLockedOutAsync(user))
            {
                return Error(423, "locked_out", L.T("Konto jest tymczasowo zablokowane po wielu nieudanych próbach. Spróbuj ponownie za kilka minut.", "The account is temporarily locked after too many failed attempts. Try again in a few minutes."));
            }

            // CheckPasswordAsync counts failed attempts towards the lockout.
            if (!await users.CheckPasswordAsync(user, request.Password ?? string.Empty))
            {
                return Error(401, "invalid_credentials", InvalidCredentialsMessage);
            }

            if (!user.EmailConfirmed)
            {
                return Error(403, "email_not_confirmed", L.T("Potwierdź adres email, aby się zalogować. Link znajdziesz w wiadomości od nas.", "Confirm your email address to sign in. The link is in the message we sent you."));
            }

            await users.ResetAccessFailedCountAsync(user);
            return await IssueSessionAsync(user, users, sessions, http, ct);
        }).RequireRateLimiting("auth");

        group.MapPost("/refresh", async (
            HttpContext http,
            UserManager<ApplicationUser> users,
            SessionService sessions,
            CancellationToken ct) =>
        {
            if (!http.Request.Headers.ContainsKey(ClientHeader))
            {
                return Error(400, "missing_client_header", L.T("Brak nagłówka klienta.", "Missing client header."));
            }

            var user = await sessions.RotateAsync(http, ct);
            if (user is null)
            {
                return Error(401, "no_session", L.T("Sesja wygasła. Zaloguj się ponownie.", "Your session has expired. Please sign in again."));
            }

            return await AuthResponseAsync(user, users, sessions);
        });

        group.MapPost("/logout", async (HttpContext http, SessionService sessions, CancellationToken ct) =>
        {
            if (!http.Request.Headers.ContainsKey(ClientHeader))
            {
                return Error(400, "missing_client_header", L.T("Brak nagłówka klienta.", "Missing client header."));
            }

            await sessions.RevokeCurrentAsync(http, ct);
            return Results.Ok(new MessageResponse(L.T("Wylogowano.", "Signed out.")));
        });

        group.MapPost("/forgot-password", async (
            ForgotPasswordRequest request,
            UserManager<ApplicationUser> users,
            IAppEmailSender mail,
            IOptions<AppUrlOptions> urls) =>
        {
            var user = await users.FindByEmailAsync(request.Email?.Trim() ?? string.Empty);
            if (user is not null)
            {
                var token = await users.GeneratePasswordResetTokenAsync(user);
                var link = BuildLink(urls.Value.FrontendUrl, "/reset-hasla",
                    ("uid", user.Id.ToString()), ("token", TokenCodec.Encode(token)));

                await mail.SendAsync(user.Email!, L.T("Reset hasła w BudgetWallet", "Reset your BudgetWallet password"), EmailTemplates.Layout(
                    L.T("Reset hasła", "Password reset"),
                    L.T("Otrzymaliśmy prośbę o zmianę hasła. Kliknij przycisk, aby ustawić nowe hasło. Link jest ważny 24 godziny.",
                        "We received a request to change your password. Click the button to set a new one. The link is valid for 24 hours."),
                    L.T("Ustaw nowe hasło", "Set a new password"),
                    link,
                    L.T("Jeśli to nie Ty prosiłeś o zmianę hasła, zignoruj tę wiadomość. Twoje hasło pozostanie bez zmian.", "If you did not ask for a password change, ignore this message. Your password stays the same.")));
            }

            return Results.Accepted(null, new MessageResponse(
                L.T("Jeśli konto o podanym adresie istnieje, wysłaliśmy na nie link do zmiany hasła.", "If an account with this address exists, we have sent it a password reset link.")));
        }).RequireRateLimiting("auth");

        group.MapPost("/reset-password", async (
            ResetPasswordRequest request,
            UserManager<ApplicationUser> users,
            SessionService sessions) =>
        {
            var user = await users.FindByIdAsync(request.UserId.ToString());
            var token = TokenCodec.Decode(request.Token);
            if (user is null || token is null)
            {
                return InvalidLink();
            }

            var result = await users.ResetPasswordAsync(user, token, request.NewPassword ?? string.Empty);
            if (!result.Succeeded)
            {
                return result.Errors.Any(e => e.Code == nameof(IdentityErrorDescriber.InvalidToken))
                    ? InvalidLink()
                    : Error(400, "password_rejected", MapErrors(result.Errors));
            }

            // Resetting through the email link also proves ownership of the address.
            if (!user.EmailConfirmed)
            {
                user.EmailConfirmed = true;
                await users.UpdateAsync(user);
            }

            // Log out every device after a password reset.
            await sessions.RevokeAllForUserAsync(user.Id);
            return Results.Ok(new MessageResponse(L.T("Hasło zostało zmienione. Możesz się teraz zalogować.", "Your password has been changed. You can sign in now.")));
        }).RequireRateLimiting("auth");

        group.MapPost("/change-password", async (
            ChangePasswordRequest request,
            ClaimsPrincipal principal,
            UserManager<ApplicationUser> users,
            SessionService sessions,
            HttpContext http,
            CancellationToken ct) =>
        {
            var user = await CurrentUserAsync(principal, users);
            if (user is null)
            {
                return Error(401, "unauthorized", L.T("Brak autoryzacji.", "Not authorized."));
            }

            var result = await users.ChangePasswordAsync(user, request.CurrentPassword ?? string.Empty, request.NewPassword ?? string.Empty);
            if (!result.Succeeded)
            {
                return Error(400, "password_rejected", MapErrors(result.Errors));
            }

            // Log out other devices; keep this one signed in with a fresh session.
            await sessions.RevokeAllForUserAsync(user.Id, ct);
            return await IssueSessionAsync(user, users, sessions, http, ct);
        }).RequireAuthorization();

        group.MapGet("/me", async (ClaimsPrincipal principal, UserManager<ApplicationUser> users) =>
        {
            var user = await CurrentUserAsync(principal, users);
            return user is null
                ? Error(401, "unauthorized", L.T("Brak autoryzacji.", "Not authorized."))
                : Results.Ok(await ToDtoAsync(user, users));
        }).RequireAuthorization();

        group.MapPatch("/profile", async (
            UpdateProfileRequest request,
            ClaimsPrincipal principal,
            UserManager<ApplicationUser> users) =>
        {
            var user = await CurrentUserAsync(principal, users);
            if (user is null)
            {
                return Error(401, "unauthorized", L.T("Brak autoryzacji.", "Not authorized."));
            }

            var name = request.DisplayName?.Trim() ?? string.Empty;
            if (name.Length is < 1 or > 60)
            {
                return Error(400, "invalid_name", L.T("Nazwa wyświetlana musi mieć od 1 do 60 znaków.", "The display name must be 1 to 60 characters long."));
            }

            user.DisplayName = name;
            await users.UpdateAsync(user);
            return Results.Ok(await ToDtoAsync(user, users));
        }).RequireAuthorization();

        return app;
    }

    internal static string RegisteredMessage => L.T(
        "Jeśli podany adres jest poprawny, wysłaliśmy na niego link potwierdzający. Sprawdź skrzynkę (także folder spam).",
        "If the address is valid, we have sent a confirmation link to it. Check your inbox (and the spam folder).");

    private static string InvalidCredentialsMessage => L.T("Nieprawidłowy login lub hasło.", "Incorrect login or password.");

    private static async Task<IResult> IssueSessionAsync(
        ApplicationUser user, UserManager<ApplicationUser> users, SessionService sessions, HttpContext http, CancellationToken ct)
    {
        await sessions.IssueRefreshTokenAsync(user, http, ct);
        return await AuthResponseAsync(user, users, sessions);
    }

    private static async Task<IResult> AuthResponseAsync(
        ApplicationUser user, UserManager<ApplicationUser> users, SessionService sessions)
    {
        var (token, expiresIn) = sessions.CreateAccessToken(user);
        return Results.Ok(new AuthResponse(token, expiresIn, await ToDtoAsync(user, users)));
    }

    private static async Task<UserDto> ToDtoAsync(ApplicationUser user, UserManager<ApplicationUser> users)
    {
        var logins = await users.GetLoginsAsync(user);
        return new UserDto(
            user.Id,
            user.UserName ?? string.Empty,
            user.Email ?? string.Empty,
            user.DisplayName,
            user.PictureUrl,
            await users.HasPasswordAsync(user),
            logins.Select(l => l.ProviderDisplayName ?? l.LoginProvider).ToList());
    }

    private static async Task<ApplicationUser?> CurrentUserAsync(ClaimsPrincipal principal, UserManager<ApplicationUser> users)
    {
        var id = principal.FindFirstValue(JwtRegisteredClaimNames.Sub);
        return id is null ? null : await users.FindByIdAsync(id);
    }

    private static async Task SendConfirmationAsync(
        ApplicationUser user, UserManager<ApplicationUser> users, IAppEmailSender mail, AppUrlOptions urls)
    {
        var token = await users.GenerateEmailConfirmationTokenAsync(user);
        var link = BuildLink(urls.FrontendUrl, "/potwierdz-email",
            ("uid", user.Id.ToString()), ("token", TokenCodec.Encode(token)));

        await mail.SendAsync(user.Email!, L.T("Potwierdź adres email w BudgetWallet", "Confirm your email for BudgetWallet"), EmailTemplates.Layout(
            L.T("Potwierdź adres email", "Confirm your email address"),
            L.T("Dziękujemy za założenie konta w BudgetWallet. Kliknij przycisk, aby je aktywować. Link jest ważny 24 godziny.",
                "Thank you for creating a BudgetWallet account. Click the button to activate it. The link is valid for 24 hours."),
            L.T("Potwierdź email", "Confirm email"),
            link,
            L.T("Jeśli to nie Ty zakładałeś konto, zignoruj tę wiadomość.", "If you did not create this account, ignore this message.")));
    }

    private static async Task SendAlreadyRegisteredAsync(string email, IAppEmailSender mail, AppUrlOptions urls)
    {
        await mail.SendAsync(email, L.T("Konto w BudgetWallet już istnieje", "Your BudgetWallet account already exists"), EmailTemplates.Layout(
            L.T("Konto już istnieje", "The account already exists"),
            L.T("Ktoś próbował założyć konto w BudgetWallet na ten adres, ale konto już istnieje. " +
                "Jeśli to Ty, zaloguj się przez Google lub Facebook, używając tego adresu email. " +
                "Jeśli chcesz logować się także hasłem, kliknij „Nie pamiętasz hasła?” na stronie logowania albo ustaw hasło w profilu.",
                "Someone tried to create a BudgetWallet account with this address, but the account already exists. " +
                "If it was you, sign in with Google or Facebook using this email address. " +
                "To sign in with a password as well, click \"Forgot your password?\" on the sign-in page or set a password in your profile."),
            L.T("Przejdź do logowania", "Go to sign in"),
            BuildLink(urls.FrontendUrl, "/logowanie"),
            L.T("Jeśli to nie Ty, zignoruj tę wiadomość. Twoje konto pozostanie bez zmian.", "If it was not you, ignore this message. Your account stays unchanged.")));
    }

    internal static string BuildLink(string baseUrl, string path, params (string Key, string Value)[] query)
    {
        var queryString = string.Join('&', query.Select(q => $"{q.Key}={Uri.EscapeDataString(q.Value)}"));
        return $"{baseUrl.TrimEnd('/')}{path}?{queryString}";
    }

    private static bool IsValidEmail(string email)
    {
        if (email.Length is 0 or > 256) return false;
        try
        {
            var address = new MailAddress(email);
            return address.Address == email;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static IResult InvalidLink() =>
        Error(400, "invalid_token", L.T("Link jest nieprawidłowy lub wygasł. Poproś o nowy.", "The link is invalid or has expired. Request a new one."));

    internal static IResult Error(int status, string code, string message) =>
        Results.Json(new ApiError(code, message), statusCode: status);

    private static string MapErrors(IEnumerable<IdentityError> errors) =>
        string.Join(" ", errors.Select(e => e.Code switch
        {
            "PasswordTooShort" => L.T("Hasło jest za krótkie (min. 10 znaków).", "The password is too short (at least 10 characters)."),
            "PasswordRequiresNonAlphanumeric" => L.T("Hasło musi zawierać znak specjalny.", "The password must contain a special character."),
            "PasswordRequiresDigit" => L.T("Hasło musi zawierać cyfrę.", "The password must contain a digit."),
            "PasswordRequiresUpper" => L.T("Hasło musi zawierać wielką literę.", "The password must contain an uppercase letter."),
            "PasswordRequiresLower" => L.T("Hasło musi zawierać małą literę.", "The password must contain a lowercase letter."),
            "PasswordRequiresUniqueChars" => L.T("Hasło musi zawierać co najmniej 4 różne znaki.", "The password must contain at least 4 different characters."),
            "DuplicateUserName" => L.T("Ta nazwa użytkownika jest zajęta.", "This username is taken."),
            "InvalidUserName" => L.T("Nazwa użytkownika może zawierać litery, cyfry, kropkę, myślnik i podkreślenie.", "A username may contain letters, digits, dots, hyphens and underscores."),
            "PasswordMismatch" => L.T("Obecne hasło jest nieprawidłowe.", "The current password is incorrect."),
            _ => e.Description
        }));
}

/// <summary>Opaque encoding so tokens travel safely inside URLs.</summary>
internal static class TokenCodec
{
    public static string Encode(string token) =>
        WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));

    public static string? Decode(string encoded)
    {
        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(encoded));
        }
        catch (FormatException)
        {
            return null;
        }
    }
}
