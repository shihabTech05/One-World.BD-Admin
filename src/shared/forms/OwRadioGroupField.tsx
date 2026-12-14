import React from 'react';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export interface OwRadioOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface OwRadioGroupFieldProps {
  id: string;
  label: string;
  value: string;
  options: OwRadioOption[];
  onChange: (value: string) => void;
  row?: boolean;
  helperText?: string;
  errorText?: string;
  required?: boolean;
  disabled?: boolean;
}

/**
 * Shared Radio Group Control (CMP-SEL-04 / ADM-89).
 * Official MUI FormControl + FormLabel + RadioGroup + Radio with accessible grouping.
 */
export const OwRadioGroupField: React.FC<OwRadioGroupFieldProps> = ({
  id,
  label,
  value,
  options,
  onChange,
  row = false,
  helperText,
  errorText,
  required = false,
  disabled = false,
}) => {
  const hasError = Boolean(errorText);
  const labelId = `${id}-label`;
  const messageId = `${id}-message`;

  return (
    <FormControl id={id} error={hasError} disabled={disabled} required={required} component="fieldset">
      <FormLabel
        id={labelId}
        sx={{
          mb: 1,
          color: hasError ? OW09_COLORS.danger : OW09_COLORS.mainText,
          '&.Mui-focused': {
            color: hasError ? OW09_COLORS.danger : OW09_COLORS.mainText,
          },
          '& .MuiFormLabel-asterisk': {
            color: OW09_COLORS.danger,
          },
        }}
      >
        {label}
      </FormLabel>
      <RadioGroup
        aria-labelledby={labelId}
        aria-describedby={helperText || errorText ? messageId : undefined}
        name={id}
        row={row}
        value={value}
        onChange={(_, next) => onChange(next)}
      >
        {options.map((opt) => (
          <FormControlLabel
            key={opt.value}
            value={opt.value}
            disabled={disabled || opt.disabled}
            control={<Radio color="primary" sx={{ minWidth: 44, minHeight: 44 }} />}
            label={opt.label}
            sx={{
              '& .MuiFormControlLabel-label': {
                fontSize: '1rem',
                lineHeight: '1.5rem',
                color: disabled || opt.disabled ? OW09_COLORS.secondaryText : OW09_COLORS.mainText,
              },
            }}
          />
        ))}
      </RadioGroup>
      {(errorText || helperText) && (
        <FormHelperText id={messageId} error={hasError} sx={{ mt: 0 }}>
          {errorText ?? helperText}
        </FormHelperText>
      )}
    </FormControl>
  );
};
