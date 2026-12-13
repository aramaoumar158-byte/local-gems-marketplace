import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/api/public/saspay-webhook')({
  server: { handlers: { POST: async ({ request }) => {
    const { handleSaspayWebhook } = await import('@/lib/saspay-webhook.server');
    return handleSaspayWebhook(request);
  } } },
});
