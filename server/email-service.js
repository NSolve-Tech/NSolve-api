export function createEmailSender({ apiKey, from }) {
  return async function sendEmail({ to, subject, text }) {
    if (!apiKey || !from) throw new Error("Email service is not configured.");
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    if (!response.ok) {
      throw new Error(`Email provider request failed with status ${response.status}.`);
    }
  };
}
