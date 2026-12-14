import React from 'react';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Switch from '@mui/material/Switch';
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
  required?: boolean;
}

/**
 * Shared Boolean Selection Control (CMP-SEL-02 / ADM-89).
 * Uses official MUI FormControl + FormControlLabel + Checkbox/Switch with accessible helper/error linkage.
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
  required = false,
}) => {
  const hasError = Boolean(errorText);
  const messageId = `${id}-message`;
  const describedBy = helperText || errorText ? messageId : undefined;

  const control =
    variant === 'switch' ? (
      <Switch
        id={id}
        checked={checked}
        onChange={(_, next) => onChange(next)}
        disabled={disabled}
        required={required}
        color="primary"
        slotProps={{
          input: {
            'aria-describedby': describedBy,
          },
        }}
      />
    ) : (
      <Checkbox
        id={id}
        checked={checked}
        onChange={(_, next) => onChange(next)}
        disabled={disabled}
        required={required}
        color="primary"
        slotProps={{
          input: {
            'aria-describedby': describedBy,
          },
        }}
        sx={{ minWidth: 44, minHeight: 44 }}
      />
    );

  return (
    <FormControl error={hasError} disabled={disabled} required={required}>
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
        <FormHelperText id={messageId} error={hasError} sx={{ mt: 0 }}>
          {errorText ?? helperText}
        </FormHelperText>
      )}
    </FormControl>
  );
};
