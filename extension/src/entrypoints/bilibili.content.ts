import { SubjumpController } from '@/content/controller';
import { DomPlayerAdapter } from '@/player/adapter';
import { BilibiliProvider } from '@/providers/bilibili';
import { PageRpcClient } from '@/shared/protocol';
import { mountSubjumpUi } from '@/ui/mount';

export default defineContentScript({
  matches: ['*://www.bilibili.com/*'],
  runAt: 'document_idle',
  async main(ctx) {
    const rpc = new PageRpcClient();
    const controller = new SubjumpController({
      site: 'bilibili',
      provider: new BilibiliProvider(rpc),
      player: new DomPlayerAdapter('bilibili'),
      rpc,
    });
    const ui = mountSubjumpUi(controller.store, controller.actions, 'bilibili');
    ctx.onInvalidated(() => {
      controller.dispose();
      ui.unmount();
      rpc.dispose();
    });
    await controller.start();
  },
});
