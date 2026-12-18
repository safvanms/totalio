import { describe, expect, it } from "vitest";
import { parseAmount, parseBillText } from "./bill-parse";

const TODAY = "2026-12-05";

describe("parseAmount", () => {
  it("reads Indian, western and comma-decimal numbers", () => {
    expect(parseAmount("1,23,456.50")).toBe(123456.5);
    expect(parseAmount("1,250")).toBe(1250);
    expect(parseAmount("12,50")).toBe(12.5);
    expect(parseAmount("1.234,50")).toBe(1234.5);
    expect(parseAmount("450")).toBe(450);
    expect(parseAmount("0")).toBeNull();
  });

  it("a comma before the last 1–2 digits is a misread decimal point, never thousands", () => {
    expect(parseAmount("1500,0")).toBe(1500);
    expect(parseAmount("1500,00")).toBe(1500);
    expect(parseAmount("1,500,00")).toBe(1500);
    expect(parseAmount("1,50,000")).toBe(150000);
  });
});

describe("₹ sign read as a digit", () => {
  const bill = (lines: string[], sub: string, total: string) =>
    `Sunrise Foods Pvt Ltd
101 Riverfront Lane, Bengaluru
Date: Time: Table: 109
25/07/2026 23:42
PAYMENT MODE - card
${lines.join("\n")}
SUBTOTAL: ${sub}
CGST (0%): ₹0.00
SGST (0%): ₹0.00
TOTAL: ${total}
THANK YOU. VISIT AGAIN.`;
  const amounts = (r: ReturnType<typeof parseBillText>) => r.items.map((i) => i.amount);

  it("some prices and the totals read with a leading 2", () => {
    const r = parseBillText(
      bill(
        ["2 x Cold Coffee 2620.00", "1 x Paneer Butter ₹270.00", "Masala", "3 x Cold Coffee 2930.00", "1 x Butter Naan ₹80.00", "2 x Cold Coffee ₹310.00", "4 x Cold Coffee 2920.00"],
        "23,130.00",
        "23,130.00",
      ),
      "2026-12-05",
    );
    expect(r.total).toBe(3130);
    expect(amounts(r)).toEqual([620, 270, 930, 80, 310, 920]);
    expect(r.confidence).not.toBe("high");
  });

  it("prices misread but the totals read correctly", () => {
    const r = parseBillText(
      bill(["2 x Cold Coffee ₹620.00", "1 x Paneer Butter 2270.00", "3 x Cold Coffee ₹930.00", "1 x Butter Naan 280.00", "2 x Cold Coffee 2310.00", "4 x Cold Coffee ₹920.00"], "₹3,130.00", "₹3,130.00"),
      "2026-12-05",
    );
    expect(r.total).toBe(3130);
    expect(amounts(r)).toEqual([620, 270, 930, 80, 310, 920]);
    expect(r.problem).toMatch(/3 item prices had the ₹ sign/);
  });

  it("real OCR output of a phone bill: every ₹ read as 2, the total's ₹ as ¥", () => {
    const r = parseBillText(
      `Sunrise Foods Pvt Ltd
Date:         Time:     Table: 109
25/07/2026 23:42
PAYMENT                  card
2 x Cold Coffee         2620.00
1 x Paneer Butter       2270.00
Masala
3 x Cold Coffee        2930.00
1 x Butter Naan          280.00
2 x Cold Coffee         2310.00
4 x Cold Coffee        2920.00
SUBTOTAL:           23,130.00
CGST (0%):              20.00
SGST (0%):              20.00
TOTAL:              ¥3,130.00
THANK YOU. VISIT AGAIN.`,
      "2026-12-05",
    );
    expect(r.total).toBe(3130);
    expect(amounts(r)).toEqual([620, 270, 930, 80, 310, 920]);
  });

  it("leaves real prices that start with 2 alone", () => {
    const r = parseBillText(bill(["Family Pack 2250.00", "Soft Drink 250.00"], "2,500.00", "2,500.00"), "2026-12-05");
    expect(r.total).toBe(2500);
    expect(amounts(r)).toEqual([2250, 250]);
  });
});

describe("photo misreads of the total", () => {
  it("decimal point lost on the total: the items and the cash line show the real amount", () => {
    const r = parseBillText(
      `SHEBA BIRIYANI
Date: 04/12/2026
Chicken Biriyani 2 440.00 880.00
Beef Fry 1 440.00 440.00
Lime Juice 2 90.00 180.00
Grand Total 150000
Cash 1500.00`,
      TODAY,
    );
    expect(r.total).toBe(1500);
    expect(r.problem).toMatch(/1,50,000.*1,500/);
    expect(r.confidence).not.toBe("high");
  });

  it("decimal point read as a comma on a phone photo", () => {
    const r = parseBillText(
      `SHEBA BIRIYANI
Date: 04/12/2026
Chicken Biriyani 2 440.00 880.00
Beef Fry 1 620.00 620.00
Grand Total 1500,0`,
      TODAY,
    );
    expect(r.total).toBe(1500);
    expect(r.problem).toBeNull();
  });

  it("only items back it up: 15000 with items adding to 1,500 (before tax)", () => {
    const r = parseBillText(
      `CAFE ARABIA
Date: 04/12/2026
Mandhi 1 900.00 900.00
Shawarma 4 120.00 480.00
Grand Total 15000`,
      TODAY,
    );
    expect(r.total).toBe(1500);
  });

  it("a correct total stays as it is, even when one item costs a tenth of it", () => {
    const r = parseBillText(
      `CITY MART
Date: 04/12/2026
Rice 5kg 1 1350.00 1350.00
Sugar 1 150.00 150.00
Grand Total 1500.00`,
      TODAY,
    );
    expect(r.total).toBe(1500);
    expect(r.problem).toBeNull();
    expect(r.confidence).toBe("high");
  });

  it("one item with a lost decimal point is fixed so the items add up", () => {
    const r = parseBillText(
      `SHEBA BIRIYANI
Date: 04/12/2026
Chicken Biriyani 2 440.00 880.00
Lime Juice 2 90.00 18000
Beef Fry 1 440.00 440.00
Grand Total 1,500.00`,
      TODAY,
    );
    expect(r.total).toBe(1500);
    expect(r.items.map((i) => i.amount)).toEqual([880, 180, 440]);
    expect(r.problem).toMatch(/item/);
  });
});

describe("parseBillText", () => {
  it("supermarket receipt: grand total, not subtotal or GST", () => {
    const r = parseBillText(
      `RELIANCE FRESH
Edappally, Kochi
GSTIN 32AABCR1234F1Z5
TAX INVOICE
Bill No: RF-20931   Date: 02/12/2026 18:42
Toor Dal 1kg        1   165.00
Amul Milk 500ml     2    58.00
Sunflower Oil 1L    1   189.00
Sub Total               412.00
CGST 2.5%                10.30
SGST 2.5%                10.30
Round Off                -0.60
Grand Total         Rs. 432.00
Total Savings             25.00
UPI                     432.00`,
      TODAY,
    );
    expect(r.total).toBe(432);
    expect(r.date).toBe("2026-12-02");
    expect(r.merchant).toBe("Reliance Fresh");
    expect(r.billNumber).toBe("RF-20931");
    expect(r.categoryHint).toBe("Groceries");
    expect(r.currency).toBe("INR");
    expect(r.confidence).toBe("high");
    expect(r.items.map((i) => i.amount)).toEqual([165, 58, 189]);
  });

  it("restaurant bill with the total on the next line and a month-name date", () => {
    const r = parseBillText(
      `Hotel Paragon
Kozhikode
Table No 12   KOT 55
28 Nov 2026
Chicken Biryani x2     520.00
Fresh Lime Soda        80.00
Sub-total             600.00
GST 5%                 30.00
NET AMOUNT
₹ 630.00
Thank you, visit again`,
      TODAY,
    );
    expect(r.total).toBe(630);
    expect(r.date).toBe("2026-11-28");
    expect(r.merchant).toBe("Hotel Paragon");
    expect(r.categoryHint).toBe("Food");
    expect(r.title).toBe("Food at Hotel Paragon");
  });

  it("fuel slip", () => {
    const r = parseBillText(
      `INDIAN OIL
SREE DURGA FUELS
Nozzle: 2  Product: PETROL
Rate: 107.45  Volume(L): 9.31
Amount: 1000.00
Date: 04-12-26 Time: 09:15`,
      TODAY,
    );
    expect(r.total).toBe(1000);
    expect(r.date).toBe("2026-12-04");
    expect(r.categoryHint).toBe("Fuel");
  });

  it("UPI payment screenshot without a total label", () => {
    const r = parseBillText(
      `Payment Successful
₹1,250
Paid to Ravi Textiles
3 Dec 2026, 4:12 pm
UPI transaction ID 433812345678`,
      TODAY,
    );
    expect(r.total).toBe(1250);
    expect(r.date).toBe("2026-12-03");
    expect(r.billNumber).toBe("433812345678");
  });

  it("electricity bill: bill date, not the due date", () => {
    const r = parseBillText(
      `KSEB Ltd
Electricity Bill
Consumer No 1155660001234
Bill Date 20/11/2026
Due Date 30/11/2026
Units consumed 182
Amount Payable 1,436.00`,
      TODAY,
    );
    expect(r.total).toBe(1436);
    expect(r.date).toBe("2026-11-20");
    expect(r.categoryHint).toBe("Electricity");
  });

  it("copes with OCR slips (O for 0) and a future-looking date it must ignore", () => {
    const r = parseBillText(
      `SHOP
T0TAL 25O.0O
Date 12/12/2099`,
      TODAY,
    );
    expect(r.total).toBe(250);
    expect(r.date).toBeNull();
  });

  it("crumpled restaurant photo (real OCR output): shop name under a logo, wrapped item names", () => {
    const r = parseBillText("Sheba\n\nSor 4\n\nheba Biriyani\n\nSE ra,l\nPE iol   73 61415\n\nSi\n\nDate: 04/12/26    Dine In: 3\n14:18\n\nCashier: biller    Bill No.: 124874\nToken No.: 65\n\n[tern                 Qty. Price Amount\n\nAlfahm Mandhi   1 440.00 440.0¢\n(Half)\n\nAlfahm Mandhi   1 860.00 860.0\n(Full)\n\nbeef Kuttan         1 180.00  180.0\nBiriyani (Half)                  ¥ Ng\n\\ Qo Bw Pet 11 200g   20\n250m         |                :\n=             or\n\nRAH 7 AEA\nTotal Qty: [4% SubiTotal. 1500.0\n\nJTAVIES TU\n\nGrand Total 2 1500,c ot\n—\n\nhank You, Viit Again     J\n\n\n", TODAY);
    expect(r.total).toBe(1500);
    expect(r.date).toBe("2026-12-04");
    expect(r.billNumber).toBe("124874");
    expect(r.merchant).toBe("Sheba Biriyani");
    expect(r.currency).not.toBe("GBP");
    expect(r.items.slice(0, 3)).toEqual([
      { name: "Alfahm Mandhi (Half)", amount: 440 },
      { name: "Alfahm Mandhi (Full)", amount: 860 },
      { name: "Beef Kuttan Biriyani (Half)", amount: 180 },
    ]);
  });

  it("clean reading of the same bill: full shop name, all items, no total lines as items", () => {
    const r = parseBillText(
      `Sheba
glo 4
Sheba Biriyani - Infopark
Edachira,Info park
PH : +91 7736141280
Date: 04/12/26 Dine In: 3
14:18
Cashier: biller Bill No.: 124874
Token No.: 65
Item Qty. Price Amount
Alfahm Mandhi 1 440.00 440.00
(Half)
Alfahm Mandhi 1 860.00 860.00
(Full)
Beef Kuttan 1 180.00 180.00
Biriyani (Half)
Mountain Dew Pet 1 20.00 20.00
250ml
Total Qty: 4 Sub Total 1500.00
Grand Total £ 1500.00
Thank You,Visit Again`,
      TODAY,
    );
    expect(r.merchant).toBe("Sheba Biriyani - Infopark");
    expect(r.title).toBe("Food at Sheba Biriyani - Infopark");
    expect(r.currency).toBeNull();
    expect(r.items.map((i) => i.amount)).toEqual([440, 860, 180, 20]);
    expect(r.items[3].name).toBe("Mountain Dew Pet");
  });

  it("not a bill", () => {
    const r = parseBillText("   ", TODAY);
    expect(r.isBill).toBe(false);
  });
});

describe("decimal point and ₹ sign misreads", () => {
  const head = `Lakshmi Stores\nDate: 02/12/2026\nSugar 1kg 52.50\nTea powder 120.00\n`;

  it("the amount in words fixes a total that lost its point", () => {
    const r = parseBillText(`${head}Grand Total 42010\nRupees Four Hundred Twenty and Ten Paise Only`, TODAY);
    expect(r.total).toBe(420.1);
    expect(r.problem).toMatch(/420\.1/);
  });

  it("the amount in words fixes a ₹ sign read as a 2 or a 7", () => {
    expect(parseBillText(`${head}Grand Total 2420.10\nRupees Four Hundred Twenty and Paise Ten Only`, TODAY).total).toBe(420.1);
    expect(parseBillText(`${head}Total: 71,250.00\nAmount in words: One Thousand Two Hundred Fifty Rupees Only`, TODAY).total).toBe(1250);
  });

  it("a total printed without its point on a bill with paise is fixed", () => {
    const r = parseBillText(`${head}Grand Total 42010`, TODAY);
    expect(r.total).toBe(420.1);
    expect(r.confidence).not.toBe("high");
  });

  it("keeps a whole-rupee total that the items prove", () => {
    expect(parseBillText(`Lakshmi Stores\nDate: 02/12/2026\nRice 5kg 500.00\nOil 1L 750.00\nTotal 1250`, TODAY).total).toBe(1250);
  });

  it("a point read as a space, an apostrophe or a colon", () => {
    expect(parseBillText(`${head}Grand Total 420 10`, TODAY).total).toBe(420.1);
    expect(parseBillText(`${head}Grand Total 420'10`, TODAY).total).toBe(420.1);
    expect(parseBillText(`${head}Grand Total 420:10`, TODAY).total).toBe(420.1);
  });

  it("a ₹ sign read as % or & before the amount, but a tax rate stays a rate", () => {
    expect(parseBillText(`${head}Grand Total % 420.10`, TODAY).total).toBe(420.1);
    expect(parseBillText(`${head}GST 18 % 32.40\nGrand Total & 420.10`, TODAY).total).toBe(420.1);
  });
});
