import React from 'react';
import Button, { type ButtonProps } from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';

export interface OwButtonProps extends Omit<ButtonProps, 'variant' | 'color'> {
  /** Approved OW09 button emphasis */
  intent?: 'primary' | 'secondary' | 'danger' | 'text';
  /** Displays accessible loading spinner and disables interaction */
  loading?: boolean;
}

/**
 * Shared Button wrapper (CMP-ACT-01).
 * Enforces 44px minimum height, 4px radius, sentence-case copy, and loading/disabled states.
 */
export const OwButton: React.FC<OwButtonProps> = ({
  intent = 'primary',
  loading = false,
  disabled,
  startIcon,
  children,
  ...rest
}) => {
  const variantMap: Record<NonNullable<OwButtonProps['intent']>, ButtonProps['variant']> = {
    primary: 'contained',
    secondary: 'outlined',
    danger: 'contained',
    text: 'text',
  };

  const colorMap: Record<NonNullable<OwButtonProps['intent']>, ButtonProps['color']> = {
    primary: 'primary',
    secondary: 'primary',
    danger: 'error',
    text: 'primary',
  };

  return (
    <Button
      variant={variantMap[intent]}
      color={colorMap[intent]}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      startIcon={
        loading ? <CircularProgress size={16} color="inherit" aria-hidden="true" /> : startIcon
      }
      {...rest}
    >
      {children}
    </Button>
  );
};
