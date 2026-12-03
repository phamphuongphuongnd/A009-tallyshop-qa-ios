/** The phone's parts of ./shareFile.ts (expo-sharing + our iOS module). Jest never loads this file. */
import * as Sharing from 'expo-sharing';

import { IS_IOS } from '@/ui/platform';

import { IosFiles } from '../../modules/ios-files';
import type { SharePorts } from './shareFile';

const nativeShare = IS_IOS ? IosFiles?.shareFile : undefined;

export const phoneSharePorts: SharePorts = {
  isIos: IS_IOS,
  iosShare: nativeShare ? (uri, title) => nativeShare.call(IosFiles, uri, title) : undefined,
  available: () => Sharing.isAvailableAsync(),
  expoShare: (uri, o) => Sharing.shareAsync(uri, { mimeType: o.mimeType, UTI: o.uti, dialogTitle: o.dialogTitle }),
};
