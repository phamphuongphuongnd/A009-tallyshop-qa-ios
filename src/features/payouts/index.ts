/**
 * S-17 / S-18 (2D logic). Pure: `payoutsView` (+ shop / All shops variants), deposit service (`saveDeposit`,
 * `removeDeposit`, `restoreDeposit`). Hooks `usePayouts`, `useDeposit` live in their own files (they open the phone
 * database): import them from './usePayouts' / './useDeposit'.
 */
export * from './payoutsView';
export * from './depositService';
export { loadModel } from './loadModel';
