import { firestoreCompanyRepo } from './firestoreCompanyRepo';
import { firestoreNewsRepo } from './firestoreNewsRepo';
import { firestoreOperationsRepo } from './firestoreOperationsRepo';

export { initFirestore, getIsFirestoreAvailable, _setIsFirestoreAvailableForTesting } from './firestoreConnection';
export {
  getSeoulDateString, getSeoulWeekString, computeUrlHash, computeNormalizedTitle,
  stripTelegramLifecycleFields, sanitizeForFirestore,
} from './firestoreValues';

export const firestoreRepo = {
  ...firestoreCompanyRepo,
  ...firestoreNewsRepo,
  ...firestoreOperationsRepo,
};
