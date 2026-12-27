import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EmailService } from '../EmailService';

const link = '<a href="//evil.example">Clicca</a>';

test('nessuna email mette nell’HTML ciò che scrive l’utente senza neutralizzarlo', async () => {
  const sent: string[] = [];
  Object.assign(EmailService, {
    isMockMode: false,
    transporter: { sendMail: async (mail: { html: string }) => void sent.push(mail.html) },
  });

  await EmailService.sendVerificationEmail('a@example.test', link, 'tok');
  await EmailService.sendPasswordResetEmail('a@example.test', link, link, 'tok');
  await EmailService.sendSecurityAlert('a@example.test', link, link, { x: link });
  await EmailService.sendAccountDeletionEmail('a@example.test', link, 'tok');
  await EmailService.sendCharacterFullBanNotice({
    email: 'a@example.test', displayName: link, characterName: link, reason: link, bannedUntilIso: null,
  });

  assert.equal(sent.length, 5);
  for (const html of sent) {
    assert.ok(!html.includes('<a href="//evil.example">'), 'HTML non neutralizzato');
    assert.ok(html.includes('&lt;a href='), 'il testo deve restare leggibile');
  }
});
