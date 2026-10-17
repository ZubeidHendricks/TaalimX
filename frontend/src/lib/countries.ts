// Countries for bank details (ISO 3166-1 alpha-2). Names come from the browser in the user's language.
const CODES = [
  'AE', 'AF', 'AL', 'AR', 'AT', 'AU', 'AZ', 'BA', 'BD', 'BE', 'BH', 'BN', 'BR', 'BW', 'CA', 'CH', 'CN', 'CY', 'CZ', 'DE',
  'DK', 'DZ', 'EG', 'ES', 'ET', 'FI', 'FR', 'GB', 'GH', 'GM', 'GR', 'HK', 'HU', 'ID', 'IE', 'IN', 'IQ', 'IT', 'JO', 'JP',
  'KE', 'KW', 'KZ', 'LB', 'LK', 'LY', 'MA', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NG', 'NL', 'NO', 'NZ', 'OM', 'PH',
  'PK', 'PL', 'PS', 'PT', 'QA', 'RO', 'SA', 'SD', 'SE', 'SG', 'SN', 'SO', 'TH', 'TN', 'TR', 'TZ', 'UG', 'US', 'UZ', 'YE',
  'ZA', 'ZM', 'ZW'
]

export function countryName(code: string) {
  try {
    return new Intl.DisplayNames(undefined, { type: 'region' }).of(code) || code
  } catch {
    return code
  }
}

export const COUNTRIES = () =>
  CODES.map(code => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name))

// Best guess at the user's country from their browser language, e.g. 'en-AU' -> 'AU'
export function guessCountry(): string | undefined {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region
    return region && CODES.includes(region) ? region : undefined
  } catch {
    return undefined
  }
}

// Banks offered as suggestions for South African accounts (free text elsewhere)
export const ZA_BANKS = ['ABSA', 'African Bank', 'Capitec', 'Discovery Bank', 'FNB', 'Investec', 'Nedbank', 'Standard Bank', 'TymeBank']
