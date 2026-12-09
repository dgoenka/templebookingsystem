import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  FormControlLabel,
  Grid2 as Grid,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import SaveIcon from '@mui/icons-material/Save';
import type { FestivalDay, FestivalPricingConfig } from '@garba/shared';
import { useState } from 'react';

export interface AdminConfigFormProps {
  config: FestivalPricingConfig;
  onSave: (updated: Partial<FestivalPricingConfig>) => Promise<void>;
}

/**
 * Organism allowing Admin users to configure all ticket prices, age thresholds,
 * currency, and active festival nights dynamically.
 */
export function AdminConfigForm({ config, onSave }: AdminConfigFormProps) {
  const [form, setForm] = useState<FestivalPricingConfig>(config);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateNumber = (field: keyof FestivalPricingConfig, val: string) => {
    setForm((prev) => ({ ...prev, [field]: Number(val) || 0 }));
  };

  const updateDay = (index: number, patch: Partial<FestivalDay>) => {
    setForm((prev) => {
      const nextDays = [...prev.festivalDays];
      nextDays[index] = { ...nextDays[index], ...patch };
      return { ...prev, festivalDays: nextDays };
    });
  };

  const addDay = () => {
    const nextIdx = form.festivalDays.length + 1;
    setForm((prev) => ({
      ...prev,
      festivalDays: [
        ...prev.festivalDays,
        {
          id: `day-${Date.now()}`,
          date: '2026-10-21',
          label: `Night ${nextIdx}`,
          isActive: true,
        },
      ],
    }));
  };

  const removeDay = (index: number) => {
    setForm((prev) => ({
      ...prev,
      festivalDays: prev.festivalDays.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedBanner(false);
    try {
      setSaving(true);
      await onSave(form);
      setSavedBanner(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box component="form" onSubmit={handleSubmit}>
      <Stack spacing={3}>
        {savedBanner && (
          <Alert severity="success">Configuration saved! Live pricing updated immediately.</Alert>
        )}
        {error && <Alert severity="error">{error}</Alert>}

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  fullWidth
                  label="Event Name"
                  value={form.festivalName}
                  onChange={(e) => setForm((p) => ({ ...p, festivalName: e.target.value }))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  label="URL Slug"
                  value={form.slug ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, slug: e.target.value }))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 2 }}>
                <TextField
                  fullWidth
                  label="Currency Code"
                  value={form.currency}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, currency: e.target.value.toUpperCase() }))
                  }
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  label="Tagline"
                  value={form.tagline ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, tagline: e.target.value }))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  label="Short Card Badge"
                  placeholder="e.g., 9 Nights of Garba"
                  value={form.shortTagline ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, shortTagline: e.target.value }))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }} sx={{ display: 'flex', alignItems: 'center' }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={form.isPublished !== false}
                      onChange={(e) => setForm((p) => ({ ...p, isPublished: e.target.checked }))}
                    />
                  }
                  label="Published on Homepage"
                />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  multiline
                  minRows={4}
                  label="Event Description (shown on customer homepage)"
                  value={form.description ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  label="Hero Image URL"
                  value={form.heroImageUrl ?? ''}
                  onChange={(e) => setForm((p) => ({ ...p, heroImageUrl: e.target.value }))}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  label="Gallery Image URLs (comma-separated)"
                  value={(form.galleryImageUrls ?? []).join(', ')}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      galleryImageUrls: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    }))
                  }
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  label="Add-On Product Label"
                  value={form.addonLabel ?? 'Dandiya Sticks'}
                  onChange={(e) => setForm((p) => ({ ...p, addonLabel: e.target.value }))}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Adult Min Age"
                  value={form.adultMinAge}
                  onChange={(e) => updateNumber('adultMinAge', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Child Min Age (Below is Free)"
                  value={form.childMinAge}
                  onChange={(e) => updateNumber('childMinAge', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Payer Min Age"
                  value={form.payerMinAge}
                  onChange={(e) => updateNumber('payerMinAge', e.target.value)}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Day Pass Adult Price"
                  value={form.dayPassAdultPrice}
                  onChange={(e) => updateNumber('dayPassAdultPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Day Pass Child Price"
                  value={form.dayPassChildPrice}
                  onChange={(e) => updateNumber('dayPassChildPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="All-Days Adult Price"
                  value={form.allDaysAdultPrice}
                  onChange={(e) => updateNumber('allDaysAdultPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="All-Days Child Price"
                  value={form.allDaysChildPrice}
                  onChange={(e) => updateNumber('allDaysChildPrice', e.target.value)}
                />
              </Grid>

              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Family Pass Price"
                  value={form.familyPassPrice}
                  onChange={(e) => updateNumber('familyPassPrice', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Family Pass Adults"
                  value={form.familyPassAdults}
                  onChange={(e) => updateNumber('familyPassAdults', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Family Pass Children"
                  value={form.familyPassChildren}
                  onChange={(e) => updateNumber('familyPassChildren', e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Dandiya Stick Pair Price"
                  value={form.dandiyaStickPrice}
                  onChange={(e) => updateNumber('dandiyaStickPrice', e.target.value)}
                />
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        <Card>
          <CardContent sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6">Festival Nights</Typography>
              <Button startIcon={<AddIcon />} onClick={addDay} variant="outlined" size="small">
                Add Night
              </Button>
            </Box>

            <Stack spacing={1.5}>
              {form.festivalDays.map((day, idx) => (
                <Grid container spacing={1.5} key={day.id} alignItems="center">
                  <Grid size={{ xs: 12, sm: 3 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="date"
                      value={day.date}
                      onChange={(e) => updateDay(idx, { date: e.target.value })}
                    />
                  </Grid>
                  <Grid size={{ xs: 12, sm: 6 }}>
                    <TextField
                      fullWidth
                      size="small"
                      value={day.label}
                      onChange={(e) => updateDay(idx, { label: e.target.value })}
                    />
                  </Grid>
                  <Grid size={{ xs: 8, sm: 2 }}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={day.isActive}
                          onChange={(e) => updateDay(idx, { isActive: e.target.checked })}
                        />
                      }
                      label="Active"
                    />
                  </Grid>
                  <Grid size={{ xs: 4, sm: 1 }}>
                    <IconButton
                      color="error"
                      onClick={() => removeDay(idx)}
                      aria-label={`Remove ${day.label}`}
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Grid>
                </Grid>
              ))}
            </Stack>
          </CardContent>
        </Card>

        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button
            type="submit"
            variant="contained"
            size="large"
            startIcon={<SaveIcon />}
            disabled={saving}
          >
            Save Configuration
          </Button>
        </Box>
      </Stack>
    </Box>
  );
}
