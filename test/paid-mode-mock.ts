// Screens read paid mode through this mock; set `mockPaidMode.paid` in a test. Paid by default,
// so screen tests keep covering the credit UI; free-mode tests switch it off.
export const mockPaidMode = { paid: true };
export const usePaidMode = () => mockPaidMode.paid;
export const loadPaidMode = async () => mockPaidMode.paid;
export const resetPaidMode = () => {};
