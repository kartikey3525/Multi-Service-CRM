function requiredText(variables: Record<string, string>, key: string): string {
  const value = variables[key]?.trim();
  if (!value || /[\r\n]/.test(value)) throw new Error(`Email variable ${key} is invalid.`);
  return value;
}

function formatRupees(amountPaiseText: string): string {
  if (!/^\d+$/.test(amountPaiseText)) throw new Error('Email amount must be integer paise.');
  const amount = BigInt(amountPaiseText);
  const rupees = (amount / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const paise = (amount % 100n).toString().padStart(2, '0');
  return `₹${rupees}.${paise}`;
}

export function renderEmail(
  template: string,
  variables: Record<string, string>,
): { subject: string; text: string } {
  if (template === 'password_reset') {
    const resetUrl = variables.resetUrl ?? '';
    return {
      subject: 'Reset your Service Network password',
      text: `A password reset was requested for your account. Use this link within one hour:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this message.`,
    };
  }
  if (template === 'application_verify') {
    return {
      subject: 'Verify your partner application email',
      text: `Hello ${variables.applicantName ?? 'there'},\n\nVerify your email to submit your partner application:\n\n${variables.verificationUrl ?? ''}\n\nThis link expires in 24 hours. If you did not start this application, you can ignore this message.`,
    };
  }
  if (template === 'application_status') {
    return {
      subject: 'Update about your partner application',
      text: `Hello ${variables.applicantName ?? 'there'},\n\nYour application status is ${variables.status ?? 'updated'}.\n\n${variables.reason ?? ''}\n\nReply to this email if you need help.`,
    };
  }
  if (template === 'plan_invoice_payment_instructions') {
    const invoiceNumber = requiredText(variables, 'invoiceNumber');
    const amount = formatRupees(requiredText(variables, 'amountPaise'));
    const applicantName = requiredText(variables, 'applicantName');
    return {
      subject: `Payment instructions for invoice ${invoiceNumber}`,
      text: [
        `Hello ${applicantName},`,
        '',
        `Your plan invoice ${invoiceNumber} is ready for payment. Total due: ${amount}.`,
        '',
        `Beneficiary: ${requiredText(variables, 'beneficiaryName')}`,
        `Bank: ${requiredText(variables, 'bankName')}`,
        `Account: ${requiredText(variables, 'accountNumber')}`,
        `IFSC: ${requiredText(variables, 'ifscCode')}`,
        `UPI: ${requiredText(variables, 'upiVpa')}`,
        '',
        'After paying, share the payment date and reference with the finance team.',
      ].join('\n'),
    };
  }
  if (template === 'partner_welcome') {
    const partnerName = requiredText(variables, 'partnerName');
    const loginUrl = requiredText(variables, 'loginUrl');
    const parsedLoginUrl = new URL(loginUrl);
    if (
      !['http:', 'https:'].includes(parsedLoginUrl.protocol) ||
      parsedLoginUrl.pathname !== '/login'
    )
      throw new Error('Partner welcome login URL is invalid.');
    return {
      subject: 'Your Service Network partner account is active',
      text: [
        `Hello ${partnerName},`,
        '',
        'Your Service Network partner account is now active.',
        'Use the invitation email sent during application approval to set your password, then sign in:',
        loginUrl,
        '',
        'If you need help accessing your account, contact your franchise administrator.',
      ].join('\n'),
    };
  }
  if (template === 'wallet_topup_rejected') {
    const amount = formatRupees(requiredText(variables, 'amountPaise'));
    const reason = requiredText(variables, 'reason');
    return {
      subject: 'Update about your wallet top-up request',
      text: [
        'Your wallet top-up request was rejected.',
        '',
        `Request amount: ${amount}.`,
        `Reason: ${reason}`,
        '',
        'Contact your finance team if you need help with this request.',
      ].join('\n'),
    };
  }
  if (template === 'wallet_topup_approved') {
    const amount = formatRupees(requiredText(variables, 'amountPaise'));
    return {
      subject: 'Your wallet top-up was approved',
      text: [
        'Your wallet top-up request was approved and credited to your available wallet balance.',
        '',
        `Amount credited: ${amount}.`,
        '',
        'Sign in to Service Network to review your wallet statement.',
      ].join('\n'),
    };
  }
  if (template === 'wallet_adjustment_applied') {
    const amount = formatRupees(requiredText(variables, 'amountPaise'));
    const direction = requiredText(variables, 'direction');
    if (!['credit', 'debit'].includes(direction))
      throw new Error('Wallet adjustment direction is invalid.');
    return {
      subject: 'A wallet balance adjustment was recorded',
      text: [
        'A finance-approved adjustment was recorded for your wallet.',
        '',
        `${direction === 'credit' ? 'Credit' : 'Debit'}: ${amount}.`,
        '',
        'Sign in to Service Network to review your wallet statement or contact your finance team with questions.',
      ].join('\n'),
    };
  }
  throw new Error(`Unsupported email template: ${template}`);
}
