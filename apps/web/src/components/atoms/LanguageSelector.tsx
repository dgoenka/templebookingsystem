import { FormControl, InputLabel, MenuItem, Select, type SelectChangeEvent } from '@mui/material';
import TranslateIcon from '@mui/icons-material/Translate';
import { SUPPORTED_LOCALES } from '@garba/shared';
import { useTranslation } from 'react-i18next';

/**
 * Atom providing an accessible language switcher for all 8 supported languages.
 */
export function LanguageSelector() {
  const { i18n, t } = useTranslation();

  const handleChange = (event: SelectChangeEvent<string>) => {
    void i18n.changeLanguage(event.target.value);
  };

  return (
    <FormControl size="small" sx={{ minWidth: { xs: 84, sm: 165 } }}>
      <InputLabel
        id="language-selector-label"
        sx={{ color: 'inherit', display: { xs: 'none', sm: 'block' } }}
      >
        {t('app.languageLabel')}
      </InputLabel>
      <Select
        labelId="language-selector-label"
        id="language-selector"
        value={i18n.language}
        label={t('app.languageLabel')}
        onChange={handleChange}
        renderValue={(value) => {
          const loc = SUPPORTED_LOCALES.find((l) => l.code === value);
          return (
            <>
              <span className="lang-short">{String(value).toUpperCase()}</span>
              <span className="lang-full">{loc ? `${loc.nativeName}` : value}</span>
            </>
          );
        }}
        startAdornment={<TranslateIcon fontSize="small" sx={{ mr: { xs: 0.5, sm: 1 }, opacity: 0.85 }} />}
        sx={{
          bgcolor: 'rgba(255,255,255,0.14)',
          color: 'inherit',
          '& .lang-short': { display: { xs: 'inline', sm: 'none' }, fontWeight: 700, fontSize: '0.8rem' },
          '& .lang-full': { display: { xs: 'none', sm: 'inline' } },
          '& .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.35)' },
          '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.7)' },
          '& .MuiSvgIcon-root': { color: 'inherit' },
        }}
      >
        {SUPPORTED_LOCALES.map((loc) => (
          <MenuItem key={loc.code} value={loc.code}>
            {loc.nativeName} ({loc.englishName})
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
