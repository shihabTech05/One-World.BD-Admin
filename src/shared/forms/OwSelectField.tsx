import React from 'react';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import FormControl from '@mui/material/FormControl';
import FormHelperText from '@mui/material/FormHelperText';
import InputAdornment from '@mui/material/InputAdornment';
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
  loading?: boolean;
  emptyOptionsLabel?: string;
  loadingText?: string;
  unresolvedValueLabel?: string;
  fullWidth?: boolean;
  minWidth?: number;
}

/**
 * Shared Select Control (CMP-SEL-01 / ADM-89 / D17).
 * Uses official MUI FormControl + Select with external accessible label,
 * 44px minimum height, loading indicator, 4px radius, and non-destructive
 * saved-value preservation during async option loading or retired reference codes.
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
  loading = false,
  emptyOptionsLabel,
  loadingText = 'Loading options…',
  unresolvedValueLabel = 'saved value — unresolved reference',
  fullWidth = true,
  minWidth,
}) => {
  const hasError = Boolean(errorText);
  const labelId = `${id}-label`;
  const messageId = `${id}-message`;

  const handleChange = (event: SelectChangeEvent<string>) => {
    onChange(event.target.value);
  };

  const optionValues = new Set(options.map((opt) => opt.value));
  const hasUnresolvedSavedValue = value !== '' && !optionValues.has(value);
  // D17: Never silently erase a persisted non-empty value while reference options load or if retired
  const safeValue = value;

  return (
    <Box sx={{ width: fullWidth ? '100%' : 'auto', minWidth: fullWidth ? 0 : minWidth, maxWidth: '100%' }}>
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
      <FormControl
        fullWidth={fullWidth}
        error={hasError}
        disabled={disabled || loading}
        sx={{ minWidth: 0, maxWidth: '100%' }}
      >
        <Select
          id={id}
          labelId={labelId}
          value={safeValue}
          onChange={handleChange}
          displayEmpty={Boolean(placeholder)}
          readOnly={readOnly}
          aria-describedby={helperText || errorText ? messageId : undefined}
          endAdornment={
            loading ? (
              <InputAdornment position="end" sx={{ mr: 3 }}>
                <CircularProgress size={16} color="primary" />
              </InputAdornment>
            ) : undefined
          }
          sx={{
            minHeight: 44,
            maxWidth: '100%',
            '& .MuiSelect-select': {
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            },
            ...(readOnly ? { backgroundColor: OW09_COLORS.surfaceSubtle } : {}),
          }}
        >
          {placeholder && (
            <MenuItem value="">
              <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>
                {placeholder}
              </Box>
            </MenuItem>
          )}
          {hasUnresolvedSavedValue && (
            <MenuItem value={value} disabled>
              <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>
                {loading ? `${value} (${loadingText})` : `${value} (${unresolvedValueLabel})`}
              </Box>
            </MenuItem>
          )}
          {options.length === 0 && emptyOptionsLabel && !hasUnresolvedSavedValue && (
            <MenuItem value="" disabled>
              <Box component="span" sx={{ color: OW09_COLORS.secondaryText }}>
                {emptyOptionsLabel}
              </Box>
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
