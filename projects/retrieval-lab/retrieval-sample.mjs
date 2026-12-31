export const SEARCH_TRADEOFFS_SAMPLE = {
  documents: [
    {
      id: "D1",
      title: "E104: Expired integration credential",
      text: "Error E104 means the integration API key has expired. Create a replacement key in Settings → Integrations, update the application secret, and restart the connection. Changing the account password will not fix this error.",
    },
    {
      id: "D2",
      title: "Account recovery",
      text: "If you forget your password, select Reset password on the login screen. A recovery link is sent to your registered email address. The link expires after fifteen minutes.",
    },
    {
      id: "D3",
      title: "Invoice downloads",
      text: "Workspace administrators can download historical invoices as a CSV file from Billing → Invoices. Each row includes the invoice date, amount, tax, and payment status. This export is suitable for bookkeeping and reconciliation.",
    },
    {
      id: "D4",
      title: "E140: Request throttling",
      text: "Error E140 means an integration exceeded its request allowance. Wait for the Retry-After interval and retry with exponential backoff. Replacing the API key does not increase the allowance.",
    },
    {
      id: "D5",
      title: "Updating a payment method",
      text: "To replace an expired credit card, open Billing → Payment methods. Enter the new card details and save. Future charges use the new card; previous invoices are unchanged.",
    },
    {
      id: "D6",
      title: "Exporting integration activity",
      text: "Administrators can export integration activity as a CSV file from Settings → Integrations → Activity. The file contains request timestamps, response codes, and connection failures. It does not contain invoices or payment amounts.",
    },
  ],
  queries: [
    { id: "Q1", text: "E104", relevantIds: ["D1"] },
    {
      id: "Q2",
      text: "I cannot remember the secret phrase that lets me into my profile. How do I regain entry?",
      relevantIds: ["D2"],
    },
    {
      id: "Q3",
      text: "Where can my accountant obtain a spreadsheet of everything we were billed last quarter?",
      relevantIds: ["D3"],
    },
    {
      id: "Q4",
      text: "E104: our connector stopped authenticating. How do we restore access?",
      relevantIds: ["D1"],
    },
    {
      id: "Q5",
      text: "How can I export a CSV of invoices for bookkeeping rather than integration activity?",
      relevantIds: ["D3"],
    },
  ],
  topK: 3,
  vectorWeight: 0.5,
};
