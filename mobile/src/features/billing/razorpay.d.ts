/* react-native-razorpay ships no types. Only what Totalio uses. */
declare module "react-native-razorpay" {
  export interface RazorpaySuccess {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }
  export interface RazorpayFailure {
    code?: number | string;
    description?: string;
    error?: { description?: string; code?: string; reason?: string };
  }
  const RazorpayCheckout: {
    open(options: Record<string, unknown>): Promise<RazorpaySuccess>;
    onExternalWalletSelection(cb: (data: unknown) => void): void;
  };
  export default RazorpayCheckout;
}
