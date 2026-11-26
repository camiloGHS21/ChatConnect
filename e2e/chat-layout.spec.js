import { test, expect } from './fixtures/app.js';

// Incidencia visual reproducida: las columnas h-100 se apilan dentro de una Card
// con overflow-hidden en <768px, dejando los mensajes y el compositor recortados.
// expected-failure NO aprueba ese diseño: cuando se arregle, obligará a actualizar esta prueba.
test('@known-issue el compositor y los mensajes del chat no deben quedar recortados', async ({ page, app }, testInfo) => {
  test.fail(testInfo.project.name === 'mobile', 'CHAT-MOBILE-001: compositor fuera de la tarjeta visible');
  await app.loginSession();
  await page.goto('/chat');
  const composer = page.getByPlaceholder('Escribe un mensaje como Asesor...', { exact: true });
  await expect(composer).toBeAttached();
  await expect(composer).toBeEnabled();
  await expect(page.locator('.chat-messages')).toContainText('Buenos días');
  const geometry = await composer.evaluate(element => {
    const input = element.getBoundingClientRect();
    const card = element.closest('.card').getBoundingClientRect();
    const messages = document.querySelector('.chat-messages').getBoundingClientRect();
    return { input: { top: input.top, bottom: input.bottom }, card: { top: card.top, bottom: card.bottom }, messagesHeight: messages.height };
  });
  await testInfo.attach('chat-geometry.json', { body: JSON.stringify(geometry, null, 2), contentType: 'application/json' });
  expect(geometry.input.top).toBeGreaterThanOrEqual(geometry.card.top);
  expect(geometry.input.bottom, 'El campo de escritura debe estar dentro del área visible del chat').toBeLessThanOrEqual(geometry.card.bottom + 1);
  expect(geometry.messagesHeight, 'El historial necesita espacio visible').toBeGreaterThan(40);
});
