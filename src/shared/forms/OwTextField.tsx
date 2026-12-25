import React, { useState } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import InputLabel from '@mui/material/InputLabel';
import TextField, { type TextFieldProps } from '@mui/material/TextField';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export interface OwTextFieldProps
  extends Omit<TextFieldProps, 'variant' | 'label' | 'error' | 'helperText'> {
  id: string;
  label: string;
  helperText?: string;
  errorText?: string;
  required?: boolean;
  fullWidth?: boolean;
  readOnly?: boolean;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
  disablePasswordToggle?: boolean;
  showPasswordLabel?: string;
  hidePasswordLabel?: string;
}

/**
 * Shared Form Input (CMP-FRM-01 / ADM-89).
 * Official MUI TextField (variant="outlined") with accessible above-input label,
 * 44px minimum height, 4px radius, 16px body value, localized error/helper text,
 * and built-in password visibility toggle for password inputs.
 */
export const OwTextField: React.FC<OwTextFieldProps> = ({
  id,
  label,
  helperText,
  errorText,
  required = false,
  fullWidth = true,
  readOnly = false,
  disabled = false,
  type,
  startAdornment,
  endAdornment,
  disablePasswordToggle = false,
  showPasswordLabel = 'Show password',
  hidePasswordLabel = 'Hide password',
  slotProps,
  sx,
  ...rest
}) => {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const hasError = Boolean(errorText);
  const messageId = `${id}-message`;
  const isPasswordField = type === 'password' && !disablePasswordToggle;
  const effectiveType = isPasswordField ? (passwordVisible ? 'text' : 'password') : type;

  const resolvedEndAdornment = isPasswordField ? (
    <InputAdornment position="end">
      {endAdornment}
      <IconButton
        type="button"
        size="small"
        edge="end"
        disabled={disabled}
        aria-label={passwordVisible ? hidePasswordLabel : showPasswordLabel}
        aria-pressed={passwordVisible}
        onClick={() => setPasswordVisible((prev) => !prev)}
        sx={{ minWidth: 40, minHeight: 40, mr: '-6px', color: OW09_COLORS.secondaryText }}
      >
        {passwordVisible ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
      </IconButton>
    </InputAdornment>
  ) : (
    endAdornment
  );

  const existingInputSlot =
    slotProps && typeof slotProps.input === 'object' && slotProps.input !== null
      ? slotProps.input
      : {};
  const existingHtmlInputSlot =
    slotProps && typeof slotProps.htmlInput === 'object' && slotProps.htmlInput !== null
      ? slotProps.htmlInput
      : {};
  const existingFormHelperSlot =
    slotProps && typeof slotProps.formHelperText === 'object' && slotProps.formHelperText !== null
      ? slotProps.formHelperText
      : {};

  return (
    <Box sx={{ width: fullWidth ? '100%' : 'auto', minWidth: 0, maxWidth: '100%' }}>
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
      <TextField
        id={id}
        variant="outlined"
        hiddenLabel
        fullWidth={fullWidth}
        required={required}
        error={hasError}
        disabled={disabled}
        type={effectiveType}
        helperText={errorText ?? helperText}
        slotProps={{
          ...slotProps,
          input: {
            readOnly,
            startAdornment,
            endAdornment: resolvedEndAdornment,
            ...existingInputSlot,
          },
          htmlInput: {
            'aria-describedby': helperText || errorText ? messageId : undefined,
            ...existingHtmlInputSlot,
          },
          formHelperText: {
            id: messageId,
            ...existingFormHelperSlot,
          },
        }}
        sx={[
          readOnly
            ? {
                '& .MuiOutlinedInput-root': {
                  backgroundColor: OW09_COLORS.surfaceSubtle,
                },
              }
            : {},
          ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
        ]}
        {...rest}
      />
    </Box>
  );
};
