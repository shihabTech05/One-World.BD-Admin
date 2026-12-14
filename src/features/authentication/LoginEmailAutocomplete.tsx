import React, { useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import InputLabel from '@mui/material/InputLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import { OW09_COLORS, OW09_RADIUS } from '../../design-system/tokens/ow09Tokens';
import type { AdminWorkspaceId, StaffRole } from '../../api/contracts/types';
import type { DevLoginProfileOption } from './devLoginProfiles';
import { filterDevLoginOptions } from './loginSelection';

export interface LoginEmailAutocompleteProps {
  id: string;
  label: string;
  email: string;
  placeholder: string;
  helperText?: string;
  options: readonly DevLoginProfileOption[];
  selectedEmail: string | null;
  disabled?: boolean;
  required?: boolean;
  formatRoleLabel: (role: StaffRole) => string;
  formatWorkspaceLabel: (workspace: AdminWorkspaceId) => string;
  onEmailInputChange: (nextEmail: string) => void;
  onSelectProfile: (profile: DevLoginProfileOption) => void;
}

/**
 * Dedicated Staff Login Email Autocomplete (P02).
 * Supports free-text email entry, focus-open dropdown in dev fixture mode,
 * multi-attribute filtering (name, email, role), and profile selection without auto-submit.
 */
export const LoginEmailAutocomplete: React.FC<LoginEmailAutocompleteProps> = ({
  id,
  label,
  email,
  placeholder,
  helperText,
  options,
  selectedEmail,
  disabled = false,
  required = true,
  formatRoleLabel,
  formatWorkspaceLabel,
  onEmailInputChange,
  onSelectProfile,
}) => {
  const [open, setOpen] = useState(false);
  const messageId = `${id}-message`;

  const selectedOption =
    options.find((opt) => opt.email.toLowerCase() === (selectedEmail ?? '').toLowerCase()) ??
    null;

  return (
    <Box sx={{ width: '100%' }}>
      <InputLabel
        htmlFor={id}
        required={required}
        sx={{
          mb: 1.5,
          display: 'block',
          color: OW09_COLORS.mainText,
          '& .MuiFormLabel-asterisk': {
            color: OW09_COLORS.danger,
          },
        }}
      >
        {label}
      </InputLabel>
      <Autocomplete<DevLoginProfileOption, false, boolean, true>
        id={id}
        freeSolo
        openOnFocus
        disableClearable={email.length === 0}
        open={open}
        onOpen={() => {
          if (!disabled) setOpen(true);
        }}
        onClose={() => setOpen(false)}
        disabled={disabled}
        fullWidth
        options={options}
        value={selectedOption ?? email}
        inputValue={email}
        popupIcon={<KeyboardArrowDownIcon fontSize="small" />}
        forcePopupIcon
        isOptionEqualToValue={(option, value) =>
          typeof value === 'string'
            ? option.email.toLowerCase() === value.toLowerCase()
            : option.staffId === value.staffId
        }
        getOptionLabel={(option) => (typeof option === 'string' ? option : option.email)}
        filterOptions={(opts, state) =>
          filterDevLoginOptions(opts, state.inputValue, selectedEmail, formatRoleLabel)
        }
        onInputChange={(_, nextInput, reason) => {
          if (reason === 'input' || reason === 'clear') {
            onEmailInputChange(nextInput);
          }
        }}
        onChange={(_, nextValue, reason) => {
          if (reason === 'selectOption' && nextValue && typeof nextValue !== 'string') {
            onSelectProfile(nextValue);
            setOpen(false);
          } else if (reason === 'clear') {
            onEmailInputChange('');
          }
        }}
        slotProps={{
          listbox: {
            sx: {
              py: 1,
              maxHeight: 310,
              '& .MuiAutocomplete-option': {
                alignItems: 'flex-start',
                py: 2.5,
                px: 3,
                borderBottom: `1px solid ${OW09_COLORS.borderSubtle}`,
                '&:last-of-type': {
                  borderBottom: 'none',
                },
                '&[aria-selected="true"]': {
                  backgroundColor: OW09_COLORS.primarySelected,
                },
              },
            },
          },
          paper: {
            sx: {
              mt: 1,
              borderRadius: `${OW09_RADIUS.card}px`,
              border: `1px solid ${OW09_COLORS.border}`,
              boxShadow: '0 8px 24px rgba(13, 63, 119, 0.12)',
            },
          },
        }}
        renderOption={(props, option) => {
          const { key, ...optionProps } = props;
          const roleText = formatRoleLabel(option.activeRole);
          const workspaceText = option.authorizedWorkspaces
            .map(formatWorkspaceLabel)
            .join(' · ');

          return (
            <Box
              component="li"
              key={key}
              {...optionProps}
              data-testid={`dev-profile-option-${option.activeRole}`}
            >
              <Box sx={{ width: '100%', minWidth: 0 }}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: 2,
                    flexWrap: 'wrap',
                  }}
                >
                  <Typography
                    variant="subtitle2"
                    sx={{ fontWeight: 600, color: OW09_COLORS.mainText }}
                  >
                    {option.fullName}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      color: OW09_COLORS.primary,
                      fontWeight: 600,
                      fontSize: '0.75rem',
                    }}
                  >
                    {roleText}
                  </Typography>
                </Box>
                <Typography
                  variant="body2"
                  sx={{
                    color: OW09_COLORS.secondaryText,
                    fontSize: '0.8125rem',
                    mt: 0.5,
                    wordBreak: 'break-word',
                  }}
                >
                  {option.email} · {workspaceText}
                </Typography>
              </Box>
            </Box>
          );
        }}
        renderInput={(params) => (
          <TextField
            {...params}
            variant="outlined"
            hiddenLabel
            required={required}
            type="email"
            placeholder={placeholder}
            helperText={helperText}
            onClick={() => {
              if (!disabled) setOpen(true);
            }}
            sx={{
              '& .MuiOutlinedInput-root.MuiAutocomplete-inputRoot': {
                minHeight: 50,
                py: '4px',
              },
            }}
            slotProps={{
              ...params.slotProps,
              htmlInput: {
                ...params.slotProps.htmlInput,
                type: 'email',
                autoComplete: 'off',
                'aria-describedby': helperText ? messageId : undefined,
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
