import React from 'react';
import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import FormHelperText from '@mui/material/FormHelperText';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select, { type SelectChangeEvent } from '@mui/material/Select';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export interface OwSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface OwSelectFieldProps {
  id: string;
  label: string;
  value: string;
  options: OwSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  helperText?: string;
  errorText?: string;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  fullWidth?: boolean;
  minWidth?: number;
}

/**
 * Shared Select Control (CMP-SEL-01).
 * Uses official MUI Select with external accessible label, 44px minimum height, and 4px radius.
 */
export const OwSelectField: React.FC<OwSelectFieldProps> = ({
  id,
  label,
  value,
  options,
  onChange,
  placeholder,
  helperText,
  errorText,
  required = false,
  disabled = false,
  readOnly = false,
  fullWidth = true,
  minWidth,
}) => {
  const hasError = Boolean(errorText);
  const labelId = `${id}-label`;
  const messageId = `${id}-message`;

  const handleChange = (event: SelectChangeEvent<string>) => {
    onChange(event.target.value);
  };

  return (
    <Box sx={{ width: fullWidth ? '100%' : 'auto', minWidth }}>
      <InputLabel
        id={labelId}
        htmlFor={id}
        required={required}
        error={hasError}
        sx={{
          mb: 1.5,
          display: 'block',
          color: hasError ? OW09_COLORS.danger : OW09_COLORS.mainText,
          '& .MuiFormLabel-asterisk': {
            color: OW09_COLORS.danger,
          },
        }}
      >
        {label}
      </InputLabel>
      <FormControl fullWidth={fullWidth} error={hasError} disabled={disabled}>
        <Select
          id={id}
          labelId={labelId}
          value={value}
          onChange={handleChange}
          displayEmpty={Boolean(placeholder)}
          readOnly={readOnly}
          aria-describedby={helperText || errorText ? messageId : undefined}
          sx={readOnly ? { backgroundColor: OW09_COLORS.surfaceSubtle } : undefined}
        >
          {placeholder && (
            <MenuItem value="">
              <span style={{ color: OW09_COLORS.secondaryText }}>{placeholder}</span>
            </MenuItem>
          )}
          {options.map((opt) => (
            <MenuItem key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </MenuItem>
          ))}
        </Select>
        {(errorText || helperText) && (
          <FormHelperText id={messageId} error={hasError}>
            {errorText ?? helperText}
          </FormHelperText>
        )}
      </FormControl>
    </Box>
  );
};
