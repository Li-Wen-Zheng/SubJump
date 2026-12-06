import { defineConfig } from 'wxt';

/**
 * 固定扩展 ID 的公钥（SPKI DER base64）。
 * 对应 ID：emlkbpjbfcgkbibdkgcmjhlogeanneif
 * 固定 key 用于桥白名单与设置迁移；私钥不在此仓库。
 */
const EXTENSION_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvXnMMF8JIY/UBTT8mEjjtwYHONEggIgxcwxZYEXG7cqcxYdmdiRXdIljq8Zj/aJPyokvDf0G8n5toU1fTYJDmFeA5+JpbCexzKLexHRfJEX8xAI5e887NsO1XqJeU05ejPn1vXY+Whet2xSiXVuTx9vMKDXI8S0tk7obOHNn5YYxbQP5Yo6c2AXPdmqCH8iWGfjxTrx4Zt82XIpUrdo9xGjuBQ+OAOrQ6ln0gobiUrkDlMLYuASuzuSr+9waDpV229XPZXOqmbFV7oNc6G+A5hI9uXuKKlcf4bPfYI9ZeObUHRYXdCTpTSRXsHHVggUe+u6iX4kq2X3PuoEpUUb1SQIDAQAB';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: 'src',
  manifestVersion: 3,
  manifest: {
    name: 'SubJump — 字幕跳句',
    description: '在 YouTube 与 B 站逐句跳转、双语对照、倍速快捷键，并支持离线视频库。',
    version: '0.1.0',
    key: EXTENSION_KEY,
    permissions: ['storage', 'unlimitedStorage', 'tts'],
    host_permissions: [
      '*://*.youtube.com/*',
      '*://*.googlevideo.com/*',
      '*://*.bilibili.com/*',
      '*://*.bilivideo.com/*',
      '*://*.bilivideo.cn/*',
      '*://*.hdslb.com/*',
      'https://translate.googleapis.com/*',
    ],
    optional_host_permissions: ['https://*/*', 'http://127.0.0.1/*'],
    action: {
      default_title: 'SubJump 字幕跳句',
    },
    minimum_chrome_version: '116',
  },
});
