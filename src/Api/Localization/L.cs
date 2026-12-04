global using BudgetWallet2.Api.Localization;
using System.Globalization;

namespace BudgetWallet2.Api.Localization;

/// <summary>
/// Picks the Polish or English text for the current request. The culture comes from the
/// Accept-Language header (see the request localization in Program.cs); Polish is the default.
/// </summary>
public static class L
{
    public static bool IsEnglish => CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "en";

    public static string T(string pl, string en) => IsEnglish ? en : pl;

    /// <summary>Two-letter code of the current language ("pl" or "en").</summary>
    public static string Lang => IsEnglish ? "en" : "pl";
}
