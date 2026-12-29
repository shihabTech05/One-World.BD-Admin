import React from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { OW09_COLORS } from '../../design-system/tokens/ow09Tokens';

export type ReviewField = { id: string; label: string; value: string };
export type ReviewDocument = { id: string; label: string; filename?: string; uploaded: boolean };
type Group = { title: string; fields: ReviewField[] };

type Props = {
  identity: Group;
  passport: Group;
  contact: Group;
  employer: Group;
  documents: ReviewDocument[];
  documentsTitle: string;
  uploadedLabel: string;
  missingLabel: string;
  versionTitle: string;
  versionDetails?: string;
};

const groupSx = {
  minWidth: 0, py: '16px',
  '&:not(:last-child)': { borderBottom: `1px solid ${OW09_COLORS.borderSubtle}` },
} as const;

function DetailGroup({ title, fields }: Group) {
  return (
    <Box component="section" sx={groupSx}>
      <Typography component="h3" sx={{fontSize: '14px', fontWeight: 600, mb: '10px', color: OW09_COLORS.mainText}}>
        {title}
      </Typography>
      <Box component="dl" sx={{m: 0}}>
        {fields.map(({id,label,value}) => (
          <Box key={id} sx={{display:'grid', gridTemplateColumns:'minmax(0, 46%) minmax(0, 1fr)', gap:'8px', py:'4px'}}>
            <Typography component="dt" sx={{fontSize:'13px', lineHeight:1.5, color:OW09_COLORS.secondaryText, overflowWrap:'anywhere'}}>{label}</Typography>
            <Typography component="dd" sx={{m:0, fontSize:'14px', lineHeight:1.5, fontWeight: value ? 500 : 400, color:value ? OW09_COLORS.mainText : OW09_COLORS.secondaryText, overflowWrap:'anywhere'}}>{value || '—'}</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

export function AssistedIntakeReviewDetails(props: Props) {
  const {identity, passport, contact, employer, documents, documentsTitle, uploadedLabel, missingLabel, versionTitle, versionDetails} = props;
  return (
    <Box sx={{containerType:'inline-size', containerName:'intake-review', minWidth:0}}>
      <Box sx={{
        display:'grid', gridTemplateColumns:'minmax(0, 1fr)',
        '@container intake-review (min-width: 900px)': {gridTemplateColumns:'minmax(0, 1fr) minmax(240px, 27%)'},
      }}>
        <Box sx={{
          display:'grid', gridTemplateColumns:'minmax(0, 1fr)', columnGap:'32px', minWidth:0,
          '@container intake-review (min-width: 660px)': {gridTemplateColumns:'repeat(2, minmax(0, 1fr))'},
          // Keep the detail groups readable when the document rail is present.
          '@container intake-review (min-width: 900px)': {gridTemplateColumns:'repeat(2, minmax(0, 1fr))'},
        }}>
          <Box sx={{minWidth:0}}><DetailGroup {...identity}/><DetailGroup {...contact}/></Box>
          <Box sx={{minWidth:0}}><DetailGroup {...passport}/><DetailGroup {...employer}/></Box>
        </Box>
        <Box component="aside" sx={{
          minWidth:0, pt:'16px',
          '@container intake-review (min-width: 900px)': {pl:'20px', borderLeft:`1px solid ${OW09_COLORS.borderSubtle}`},
          '@container intake-review (max-width: 899px)': {borderTop:`1px solid ${OW09_COLORS.borderSubtle}`, pb:'12px'},
        }}>
          <Typography component="h3" sx={{fontSize:'14px',fontWeight:600,mb:'8px'}}>{documentsTitle}</Typography>
          <Box>
            {documents.map(({id,label,filename,uploaded}) => (
              <Box key={id} sx={{display:'grid',gridTemplateColumns:'minmax(0, 1fr) auto',alignItems:'center',gap:'8px',py:'8px',
                '&:not(:last-child)':{borderBottom:`1px solid ${OW09_COLORS.borderSubtle}`}}}>
                <Box sx={{minWidth:0}}>
                  <Typography sx={{fontSize:'13px',fontWeight:500}}>{label}</Typography>
                  <Typography sx={{fontSize:'12px',color:OW09_COLORS.secondaryText,overflowWrap:'anywhere'}}>{filename || '—'}</Typography>
                </Box>
                <Typography sx={{fontSize:'12px',color:uploaded ? OW09_COLORS.success : OW09_COLORS.secondaryText,whiteSpace:'nowrap'}}>
                  {uploaded ? uploadedLabel : missingLabel}
                </Typography>
              </Box>
            ))}
          </Box>
          {versionDetails && (
            <Box component="details" sx={{borderTop:`1px solid ${OW09_COLORS.borderSubtle}`,mt:'8px',pt:'12px',color:OW09_COLORS.secondaryText,fontSize:'12px'}}>
              <Box component="summary" sx={{cursor:'pointer'}}>{versionTitle}</Box>
              <Typography sx={{fontSize:'12px',mt:'8px',overflowWrap:'anywhere'}}>{versionDetails}</Typography>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}
