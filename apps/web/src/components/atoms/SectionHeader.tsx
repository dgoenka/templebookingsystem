import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';

/**
 * Props for {@link SectionHeader}.
 */
export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
}

/**
 * Atom rendering a consistent section heading and optional helper subtitle.
 */
export function SectionHeader({ title, subtitle, icon }: SectionHeaderProps) {
  return (
    <Box sx={{ mb: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {icon}
        <Typography variant="h6" component="h2" color="text.primary">
          {title}
        </Typography>
      </Box>
      {subtitle && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {subtitle}
        </Typography>
      )}
    </Box>
  );
}
