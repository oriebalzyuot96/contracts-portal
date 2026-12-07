export const ASSET_PATHS = {
  base: 'assets',

  images: {
    base: 'assets/images',
    icons: {
      base: 'assets/images/icons',
      add: '/assets/images/icons/add.svg',
      delete: '/assets/images/icons/delete.svg',
      closeSmall: '/assets/images/icons/close_small.svg',
      error: '/assets/images/azm/approval/error.svg',
      checkCircle: '/assets/images/azm/approval/check_circle.svg',
      contracts: '/assets/images/icons/contracts.svg',
      recipient: '/assets/images/icons/recipient.svg',
    },
    azm: {
      approval: {
        base: 'assets/images/azm/approval',
        closeSmall: '/assets/images/azm/approval/close_small.svg',
        dgaLogo: '/assets/images/azm/approval/DGA-Logo 1.svg',
        azmDigital: '/assets/images/azm/approval/Azm Digital 1.svg',
        footerSec: '/assets/images/azm/approval/footer_sec.svg',
        error: '/assets/images/azm/approval/error.svg',
        thanks: '/assets/images/azm/approval/thanks.svg',
        checkCircle: '/assets/images/azm/approval/check_circle.svg',
      },
      shared: {
        cloudDownload: '/assets/images/azm/shared/cloud_download.svg',
        keyboardArrowLeft: '/assets/images/azm/shared/keyboard_arrow_left.svg',
      },
    },
    dialogs: {
      base: 'assets/images/dialogs',
      error: '/assets/images/dialogs/error.svg',
    },
    logo: '/assets/images/logo-mini.png',
    logoMini: '/assets/images/logo-mini.png',
  },

  fonts: {
    base: 'assets/fonts',
    material: {
      base: 'assets/fonts/material',
      materialIcons: '/assets/fonts/material/MaterialIcons-Regular.woff2',
      materialSymbols: '/assets/fonts/material/MaterialSymbolsOutlined[FILL,GRAD,opsz,wght.woff2',
    },
  },

  animations: {
    base: 'assets/animations',
    loader: 'assets/animations/system-loader.json',
  },

  icon: (name: string) => `/assets/images/icons/${name}`,
  azmApprovalIcon: (name: string) => `/assets/images/azm/approval/${name}`,
} as const;
