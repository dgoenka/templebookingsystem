import {
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  useMediaQuery,
  useTheme,
  type SelectChangeEvent,
} from '@mui/material';
import LanguageIcon from '@mui/icons-material/Language';
import { SUPPORTED_LOCALES } from '@garba/shared';
import { useTranslation } from 'react-i18next';

/**
 * Atom providing an accessible language switcher for all 8 supported languages.
 */
export function LanguageSelector() {
  const { i18n, t } = useTranslation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const handleChange = (event: SelectChangeEvent<string>) => {
    void i18n.changeLanguage(event.target.value);
  };

  return (
    <FormControl size="small" sx={{ minWidth: { xs: 84, sm: 165 } }}>
      {!isMobile && (
        <InputLabel id="language-selector-label" sx={{ color: 'inherit' }}>
          {t('app.languageLabel')}
        </InputLabel>
      )}
      <Select
        labelId={isMobile ? undefined : 'language-selector-label'}
        id="language-selector"
        value={i18n.language}
        label={isMobile ? undefined : t('app.languageLabel')}
        inputProps={{ 'aria-label': t('app.languageLabel') }}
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
        startAdornment={<LanguageIcon fontSize="small" sx={{ mr: { xs: 0.5, sm: 1 }, opacity: 0.85 }} />}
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
