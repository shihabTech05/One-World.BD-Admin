import React from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import InputLabel from '@mui/material/InputLabel';
import TextField from '@mui/material/TextField';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export interface OwAutocompleteOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface OwAutocompleteFieldProps {
  id: string;
  label: string;
  value: string;
  options: OwAutocompleteOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  helperText?: string;
  errorText?: string;
  required?: boolean;
  disabled?: boolean;
  loading?: boolean;
  noOptionsText?: string;
  fullWidth?: boolean;
}

/**
 * Shared Searchable Select Control (CMP-SEL-03 / ADM-89).
 * Uses official MUI Autocomplete + TextField (variant="outlined") with accessible above-input label.
 */
export const OwAutocompleteField: React.FC<OwAutocompleteFieldProps> = ({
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
  loading = false,
  noOptionsText = 'No options',
  fullWidth = true,
}) => {
  const hasError = Boolean(errorText);
  const messageId = `${id}-message`;
  const selectedOption = options.find((opt) => opt.value === value) ?? null;

  return (
    <Box sx={{ width: fullWidth ? '100%' : 'auto' }}>
      <InputLabel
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
      <Autocomplete<OwAutocompleteOption, false, false, false>
        id={id}
        fullWidth={fullWidth}
        disabled={disabled}
        loading={loading}
        options={options}
        value={selectedOption}
        noOptionsText={noOptionsText}
        getOptionLabel={(opt) => opt.label}
        getOptionDisabled={(opt) => Boolean(opt.disabled)}
        isOptionEqualToValue={(a, b) => a.value === b.value}
        onChange={(_, next) => onChange(next ? next.value : '')}
        renderInput={(params) => (
          <TextField
            {...params}
            variant="outlined"
            hiddenLabel
            required={required}
            error={hasError}
            placeholder={placeholder}
            helperText={errorText ?? helperText}
            slotProps={{
              ...params.slotProps,
              input: {
                ...params.slotProps.input,
                endAdornment: (
                  <>
                    {loading ? <CircularProgress color="primary" size={16} /> : null}
                    {params.slotProps.input?.endAdornment}
                  </>
                ),
              },
              htmlInput: {
                ...params.slotProps.htmlInput,
                'aria-describedby': helperText || errorText ? messageId : undefined,
              },
              formHelperText: {
                id: messageId,
              },
            }}
          />
        )}
      />
    </Box>
  );
};
