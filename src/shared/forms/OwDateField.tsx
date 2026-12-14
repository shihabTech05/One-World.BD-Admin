import React from 'react';
import Box from '@mui/material/Box';
import FormHelperText from '@mui/material/FormHelperText';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';
import { OwTextField, type OwTextFieldProps } from './OwTextField';

export interface OwDateFieldProps
  extends Omit<OwTextFieldProps, 'type' | 'multiline' | 'rows' | 'minRows' | 'maxRows'> {
  minDate?: string;
  maxDate?: string;
}

/**
 * Shared institutional date input built on official MUI TextField via OwTextField (OW09 CMP-FRM-02).
 * Enforces explicit visible label, tabular numerals, consistent 44px height, and min/max bounds.
 */
export const OwDateField: React.FC<OwDateFieldProps> = ({
  minDate,
  maxDate,
  slotProps,
  sx,
  ...rest
}) => {
  const existingHtmlInput =
    slotProps && typeof slotProps.htmlInput === 'object' && slotProps.htmlInput !== null
      ? slotProps.htmlInput
      : {};

  return (
    <OwTextField
      {...rest}
      type="date"
      slotProps={{
        ...slotProps,
        htmlInput: {
          ...existingHtmlInput,
          ...(minDate ? { min: minDate } : {}),
          ...(maxDate ? { max: maxDate } : {}),
        },
      }}
      sx={[
        {
          '& input[type="date"]': {
            fontVariantNumeric: 'tabular-nums',
            color: OW09_COLORS.mainText,
          },
        },
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
    />
  );
};

export interface OwDateRangeFieldProps {
  idPrefix: string;
  startLabel: string;
  endLabel: string;
  startValue: string;
  endValue: string;
  onStartChange: (value: string) => void;
  onEndChange: (value: string) => void;
  minDate?: string;
  maxDate?: string;
  startRequired?: boolean;
  endRequired?: boolean;
  readOnly?: boolean;
  disabled?: boolean;
  errorText?: string;
  helperText?: string;
}

/**
 * Paired institutional date range control enforcing start <= end coherence across filters and forms.
 */
export const OwDateRangeField: React.FC<OwDateRangeFieldProps> = ({
  idPrefix,
  startLabel,
  endLabel,
  startValue,
  endValue,
  onStartChange,
  onEndChange,
  minDate,
  maxDate,
  startRequired,
  endRequired,
  readOnly,
  disabled,
  errorText,
  helperText,
}) => {
  const effectiveEndMin = startValue || minDate;
  const effectiveStartMax = endValue || maxDate;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          gap: 3,
        }}
      >
        <OwDateField
          id={`${idPrefix}-start`}
          label={startLabel}
          value={startValue}
          onChange={(e) => onStartChange(e.target.value)}
          minDate={minDate}
          maxDate={effectiveStartMax}
          required={startRequired}
          readOnly={readOnly}
          disabled={disabled}
          slotProps={{ htmlInput: { 'aria-invalid': Boolean(errorText) || undefined } }}
        />
        <OwDateField
          id={`${idPrefix}-end`}
          label={endLabel}
          value={endValue}
          onChange={(e) => onEndChange(e.target.value)}
          minDate={effectiveEndMin}
          maxDate={maxDate}
          required={endRequired}
          readOnly={readOnly}
          disabled={disabled}
          slotProps={{ htmlInput: { 'aria-invalid': Boolean(errorText) || undefined } }}
        />
      </Box>
      {(errorText || helperText) && (
        <FormHelperText error={Boolean(errorText)} sx={{ mt: 0 }}>
          {errorText ?? helperText}
        </FormHelperText>
      )}
    </Box>
  );
};
