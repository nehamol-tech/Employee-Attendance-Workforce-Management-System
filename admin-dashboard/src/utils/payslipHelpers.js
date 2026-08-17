export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const EARNING_FIELDS = [
  { key: "basic", label: "Basic Salary" },
  { key: "hra", label: "House Rent Allowance (HRA)" },
  { key: "conveyance", label: "Conveyance Allowance" },
  { key: "medical", label: "Medical Allowance" },
  { key: "special", label: "Special Allowance" },
  { key: "bonus", label: "Bonus" },
  { key: "incentives", label: "Incentives" },
  { key: "overtime", label: "Overtime" },
  { key: "other", label: "Other Earnings" },
];

export const STATUS_LABELS = { draft: "Draft", generated: "Generated", paid: "Paid" };
export const STATUS_BADGE_CLASS = { draft: "badge-none", generated: "badge-info", paid: "badge-live" };
export const PAYMENT_METHOD_LABELS = { bank_transfer: "Bank Transfer", cash: "Cash", cheque: "Cheque", upi: "UPI" };

export function formatCurrency(n) {
  return `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function sumFields(obj, fields) {
  return fields.reduce((total, f) => total + (Number(obj?.[f.key]) || 0), 0);
}
