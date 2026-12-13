import React from 'react';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Switch from '@mui/material/Switch';
import Box from '@mui/material/Box';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export interface OwCheckboxFieldProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  variant?: 'checkbox' | 'switch';
  helperText?: string;
  errorText?: string;
  disabled?: boolean;
}

/**
 * Shared Boolean Selection Control (CMP-SEL-02).
 */
export const OwCheckboxField: React.FC<OwCheckboxFieldProps> = ({
  id,
  label,
  checked,
  onChange,
  variant = 'checkbox',
  helperText,
  errorText,
  disabled = false,
}) => {
  const control =
    variant === 'switch' ? (
      <Switch
        id={id}
        checked={checked}
        onChange={(_, next) => onChange(next)}
        disabled={disabled}
        color="primary"
      />
    ) : (
      <Checkbox
        id={id}
        checked={checked}
        onChange={(_, next) => onChange(next)}
        disabled={disabled}
        color="primary"
        sx={{ minWidth: 44, minHeight: 44 }}
      />
    );

  return (
    <Box>
      <FormControlLabel
        control={control}
        label={label}
        sx={{
          ml: variant === 'checkbox' ? -1.5 : 0,
          '& .MuiFormControlLabel-label': {
            fontSize: '1rem',
            lineHeight: '1.5rem',
            color: disabled ? OW09_COLORS.secondaryText : OW09_COLORS.mainText,
          },
        }}
      />
      {(errorText || helperText) && (
        <FormHelperText error={Boolean(errorText)} sx={{ mt: 0 }}>
          {errorText ?? helperText}
        </FormHelperText>
      )}
    </Box>
  );
};
