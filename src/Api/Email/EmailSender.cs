using BudgetWallet2.Api.Configuration;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using MimeKit;

namespace BudgetWallet2.Api.Email;

public interface IAppEmailSender
{
    Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default);
}

/// <summary>Sends mail through SMTP when Email:Smtp:Host is set. Without SMTP in Development, writes .eml files to PickupDirectory.</summary>
public sealed class AppEmailSender(IOptions<SmtpOptions> options, IHostEnvironment environment, ILogger<AppEmailSender> logger) : IAppEmailSender
{
    private readonly SmtpOptions _smtp = options.Value;

    public async Task SendAsync(string to, string subject, string htmlBody, CancellationToken ct = default)
    {
        var message = new MimeMessage();
        message.From.Add(new MailboxAddress(_smtp.FromName, _smtp.FromAddress));
        message.To.Add(MailboxAddress.Parse(to));
        message.Subject = subject;
        message.Body = new TextPart("html") { Text = htmlBody };

        if (string.IsNullOrWhiteSpace(_smtp.Host))
        {
            if (environment.IsDevelopment() && !string.IsNullOrWhiteSpace(_smtp.PickupDirectory))
            {
                // Development only: save the message as .eml so it can be opened in any mail client.
                // The folder is git-ignored; the files contain one-time links.
                var directory = Path.Combine(environment.ContentRootPath, _smtp.PickupDirectory);
                Directory.CreateDirectory(directory);
                var path = Path.Combine(directory, $"{DateTime.UtcNow:yyyyMMdd-HHmmss}-{Guid.NewGuid():N}.eml");
                await message.WriteToAsync(path, ct);
                logger.LogInformation("[DEV] Wiadomość '{Subject}' zapisana do {Path}", subject, path);
            }
            else
            {
                // Never log bodies: they contain one-time links.
                logger.LogWarning("SMTP nie jest skonfigurowany. Wiadomość '{Subject}' dla {Recipient} nie została wysłana.", subject, MaskEmail(to));
            }
            return;
        }

        using var client = new SmtpClient();
        var secure = _smtp.UseStartTls ? SecureSocketOptions.StartTls : SecureSocketOptions.Auto;
        await client.ConnectAsync(_smtp.Host, _smtp.Port, secure, ct);
        if (!string.IsNullOrEmpty(_smtp.User))
        {
            await client.AuthenticateAsync(_smtp.User, _smtp.Password, ct);
        }
        await client.SendAsync(message, ct);
        await client.DisconnectAsync(true, ct);
    }

    private static string MaskEmail(string email)
    {
        var at = email.IndexOf('@');
        if (at <= 1) return "***";
        return $"{email[0]}***{email[at..]}";
    }
}

public static class EmailTemplates
{
    public static string Layout(string title, string intro, string buttonText, string link, string footer)
    {
        return $$"""
        <!doctype html>
        <html lang="{{L.Lang}}">
        <body style="margin:0;padding:24px;background:#0c0c0e;font-family:Helvetica,Arial,sans-serif;color:#f4f4f5;">
          <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#17171b;border-radius:20px;padding:32px;">
            <tr><td>
              <p style="margin:0 0 8px;color:#ff7a2f;font-weight:700;letter-spacing:.04em;">BudgetWallet</p>
              <h1 style="margin:0 0 16px;font-size:22px;">{{title}}</h1>
              <p style="margin:0 0 24px;line-height:1.5;color:#c4c4cc;">{{intro}}</p>
              <p style="margin:0 0 24px;">
                <a href="{{link}}" style="display:inline-block;padding:14px 22px;border-radius:14px;background:linear-gradient(135deg,#ff8a3d,#e8521a);color:#fff;text-decoration:none;font-weight:700;">{{buttonText}}</a>
              </p>
              <p style="margin:0 0 8px;font-size:13px;color:#8b8b95;">{{L.T("Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:", "If the button does not work, copy this address into your browser:")}}<br><span style="word-break:break-all;">{{link}}</span></p>
              <p style="margin:24px 0 0;font-size:12px;color:#6b6b75;">{{footer}}</p>
            </td></tr>
          </table>
        </body>
        </html>
        """;
    }
}
