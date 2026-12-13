import React from 'react';
import Box from '@mui/material/Box';
import FormHelperText from '@mui/material/FormHelperText';
import InputLabel from '@mui/material/InputLabel';
import OutlinedInput, { type OutlinedInputProps } from '@mui/material/OutlinedInput';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export interface OwTextFieldProps extends Omit<OutlinedInputProps, 'label'> {
  id: string;
  label: string;
  helperText?: string;
  errorText?: string;
  required?: boolean;
  fullWidth?: boolean;
}

/**
 * Shared Form Input (CMP-FRM-01).
 * 14px/20px label above input, 44px minimum height, 4px radius, 16px body value, 14px helper/error text.
 */
export const OwTextField: React.FC<OwTextFieldProps> = ({
  id,
  label,
  helperText,
  errorText,
  required = false,
  fullWidth = true,
  readOnly,
  disabled,
  ...rest
}) => {
  const hasError = Boolean(errorText);
  const messageId = `${id}-message`;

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
      <OutlinedInput
        id={id}
        fullWidth={fullWidth}
        required={required}
        error={hasError}
        readOnly={readOnly}
        disabled={disabled}
        aria-describedby={helperText || errorText ? messageId : undefined}
        sx={
          readOnly
            ? {
                backgroundColor: OW09_COLORS.surfaceSubtle,
              }
            : undefined
        }
        {...rest}
      />
      {(errorText || helperText) && (
        <FormHelperText id={messageId} error={hasError}>
          {errorText ?? helperText}
        </FormHelperText>
      )}
    </Box>
  );
};
