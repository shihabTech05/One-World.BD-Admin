import type {PhysicalContext} from './office-client.mjs';
export type PhysicalIssue='inspection'|'header'|'access'|'criteria'|'areas'|'files'|'attestation';
export function physicalReadiness(context:PhysicalContext|null|undefined):PhysicalIssue[];
