import { NextResponse } from "next/server";
import { defaultRemittanceProvider } from "@/lib/remittance/sandboxProvider";
import { FEMA_PURPOSE_CODES } from "@/lib/compliance/service";

export async function GET() {
  return NextResponse.json({
    provider: {
      code: defaultRemittanceProvider.providerCode,
      displayName: defaultRemittanceProvider.displayName,
      isSandbox: defaultRemittanceProvider.isSandbox,
    },
    currencies: defaultRemittanceProvider.getSupportedCurrencies(),
    corridors: defaultRemittanceProvider.getSupportedCorridors(),
    femaPurposeCodes: FEMA_PURPOSE_CODES,
  });
}
