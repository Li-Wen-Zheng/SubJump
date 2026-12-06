import { SubjumpController } from '@/content/controller';
import { DomPlayerAdapter } from '@/player/adapter';
import { YouTubeProvider } from '@/providers/youtube';
import { PageRpcClient } from '@/shared/protocol';
import { mountSubjumpUi } from '@/ui/mount';

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  runAt: 'document_idle',
  async main(ctx) {
    const rpc = new PageRpcClient();
    const controller = new SubjumpController({
      site: 'youtube',
      provider: new YouTubeProvider(rpc),
      player: new DomPlayerAdapter('youtube'),
      rpc,
    });
    const ui = mountSubjumpUi(controller.store, controller.actions, 'youtube');
    ctx.onInvalidated(() => {
      controller.dispose();
      ui.unmount();
      rpc.dispose();
    });
    await controller.start();
  },
});
