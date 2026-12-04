namespace BudgetWallet2.Api.Auth;

public sealed record RegisterRequest(string UserName, string Email, string Password);

public sealed record LoginRequest(string Login, string Password);

public sealed record ConfirmEmailRequest(Guid UserId, string Token);

public sealed record ResendConfirmationRequest(string Email);

public sealed record ForgotPasswordRequest(string Email);

public sealed record ResetPasswordRequest(Guid UserId, string Token, string NewPassword);

public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record UpdateProfileRequest(string DisplayName);

public sealed record UserDto(
    Guid Id,
    string UserName,
    string Email,
    string DisplayName,
    string? PictureUrl,
    bool HasPassword,
    IReadOnlyList<string> Providers);

public sealed record AuthResponse(string AccessToken, int ExpiresIn, UserDto User);

public sealed record ApiError(string Code, string Message);

public sealed record MessageResponse(string Message);

public sealed record ProvidersResponse(bool Google, bool Facebook);
