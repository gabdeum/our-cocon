import { describe, expect, it } from 'vitest';
import { CONTACT_MESSAGE_MAX, ContactMessage, ContactTopic, contactErrors, contactTopics } from './contact';

const valid = { name: 'Eva', email: 'eva@example.com', topic: 'idea', message: 'Hello!' };
const firstIssue = (input: unknown) => ContactMessage.safeParse(input).error?.issues[0];

describe('ContactMessage (spec 090 FR-008)', () => {
  it('accepts a message and trims it', () => {
    expect(ContactMessage.parse({ ...valid, email: ' eva@example.com ', message: ' Hi ' })).toEqual({
      ...valid,
      message: 'Hi',
    });
  });

  it('accepts a message without a name', () => {
    expect(ContactMessage.safeParse({ email: valid.email, topic: 'other', message: 'Hi' }).success).toBe(true);
  });

  it('says what to fix for a missing email, a wrong email and a missing message', () => {
    expect(firstIssue({ ...valid, email: '  ' })?.message).toBe(contactErrors.emailMissing);
    expect(firstIssue({ ...valid, email: 'eva@' })?.message).toBe(contactErrors.emailInvalid);
    expect(firstIssue({ ...valid, message: '   ' })?.message).toBe(contactErrors.messageMissing);
  });

  it('takes up to 5,000 characters', () => {
    expect(ContactMessage.safeParse({ ...valid, message: 'a'.repeat(CONTACT_MESSAGE_MAX) }).success).toBe(true);
    expect(ContactMessage.safeParse({ ...valid, message: 'a'.repeat(CONTACT_MESSAGE_MAX + 1) }).success).toBe(false);
  });

  it('takes only the form’s topics, and nothing extra', () => {
    expect(ContactMessage.safeParse({ ...valid, topic: 'billing' }).success).toBe(false);
    expect(ContactMessage.safeParse({ ...valid, phone: '123' }).success).toBe(false);
  });

  it('has a label for every topic, in the form’s order', () => {
    expect(Object.keys(contactTopics)).toEqual(ContactTopic.options);
  });
});
