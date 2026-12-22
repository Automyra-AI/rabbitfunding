import { mockDeals, mockPayoutEvents } from '../data/mockData'

const USE_MOCK_DATA = !import.meta.env.VITE_GOOGLE_SHEETS_API_KEY

// Helper function to parse numbers with commas (e.g., "3,900" -> 3900)
const parseNumber = (value) => {
  if (value === null || value === undefined || value === '') return 0
  // Remove commas and dollar signs, then parse
  const cleaned = String(value).replace(/[$,]/g, '').trim()
  const parsed = parseFloat(cleaned)
  return isNaN(parsed) ? 0 : parsed
}

// Helper to detect a truthy "Deleted" flag from a sheet cell
// (accepts TRUE / true / "yes" / 1 — anything else is treated as not deleted)
const isDeletedFlag = (value) => {
  if (value === true) return true
  const v = String(value ?? '').toLowerCase().trim()
  return v === 'true' || v === 'yes' || v === '1' || v === 'deleted'
}

export const fetchDealsData = async () => {
  if (USE_MOCK_DATA) {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500))
    return mockDeals
  }

  try {
    const spreadsheetId = import.meta.env.VITE_GOOGLE_SHEETS_SPREADSHEET_ID
    const sheetName = import.meta.env.VITE_GOOGLE_SHEETS_DEALS_TAB || 'Deals'
    const apiKey = import.meta.env.VITE_GOOGLE_SHEETS_API_KEY

    // URL encode the sheet name to handle spaces and special characters
    const encodedSheetName = encodeURIComponent(sheetName)
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheetName}?key=${apiKey}`

    console.log('Fetching deals from:', sheetName)

    const response = await fetch(url)
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error('API Error Response:', errorData)
      throw new Error(`Failed to fetch deals data: ${response.statusText} - ${errorData.error?.message || 'Unknown error'}`)
    }

    const data = await response.json()
    const rows = data.values

    if (!rows || rows.length === 0) {
      console.warn('No data found in Deals sheet')
      return []
    }

    console.log(`✅ Found ${rows.length - 1} deals in Google Sheets`)

    // First row is headers - normalize to lowercase with underscores
    const headers = rows[0].map(h => h.toLowerCase().replace(/\s+/g, '_'))

    console.log('Sheet headers:', headers)

    // Convert rows to objects - exact values from sheet, no calculations
    // Sheet columns by INDEX (0-based) - UPDATED STRUCTURE:
    // 0: QBO Customer ID, 1: QBO Customer Name, 2: Contract ID, 3: Receivables Purchased Amount,
    // 4: Actum Merchant ID, 5: Funded Date, 6: Purchase Price,
    // 7: Deal ID, 8: Client Name, 9: Principal Collected, 10: Status, 11: Funded Date (duplicate),
    // 12: Expected Amount, 13: Expected Amount Low, 14: Expected Amount High, 15: Updated Date,
    // 16: Last QBO JE, 17: Last Payment Date, 18: Last Payment Amount, 19: Last HistoryKey ID,
    // 20: Fee Collected, 21: Customer Email, 22: Syndicated Amount - Origination,
    // 23: Payment Frequency (Daily / Weekly / Monthly)
    // 24: Deleted (col Y) — TRUE means soft-deleted; hidden from the app

    const deals = rows.slice(1).map((row, index) => {
      // Parse key values for factor rate calculation
      const receivablesPurchasedAmount = parseNumber(row[3])  // Total Payback amount
      const purchasePrice = parseNumber(row[6])               // Syndicated Amount (what we funded)
      const syndicatedAmountOrigination = parseNumber(row[22]) // Syndicated Amount - Origination

      // Calculate Factor Rate = Receivables Purchased Amount / Purchase Price
      const factorRate = purchasePrice > 0 ? receivablesPurchasedAmount / purchasePrice : 1.536

      return {
        // Unique ID
        id: index + 1,

        // Exact values from sheet columns
        qbo_customer_id: row[0] || '',
        qbo_customer_name: row[1] || '',
        contract_id: row[2] || '',
        receivables_purchased_amount: receivablesPurchasedAmount,  // Total Payback
        actum_merchant_id: row[4] || '',
        funded_date: row[5] || '',
        purchase_price: purchasePrice,                              // Syndicated Amount
        principal_advanced: purchasePrice,                          // Alias for compatibility
        deal_id: row[7] || '',
        client_name: row[8] || '',
        principal_collected: parseNumber(row[9]),
        status: row[10] || '',
        expected_amount: parseNumber(row[12]),
        expected_amount_low: parseNumber(row[13]),
        expected_amount_high: parseNumber(row[14]),
        updated_date: row[15] || '',
        last_qbo_je: row[16] || '',
        last_payment_date: row[17] || '',
        last_payment_amount: parseNumber(row[18]),
        last_historykey_id: row[19] || '',
        fee_collected: parseNumber(row[20]),
        customer_email: row[21] || '',
        syndicated_amount_origination: syndicatedAmountOrigination,
        payment_frequency: (row[23] || 'Business Day').trim(),  // Business Day / Weekly / Monthly

        // Soft-delete flag (col Y / index 24)
        _deleted: isDeletedFlag(row[24]),

        // Calculated Factor Rate per deal
        factor_rate: factorRate,

        // For table display
        date_funded: row[5] || ''
      }
    })

    // Hide soft-deleted deals — only show rows where Deleted is FALSE/empty
    const activeDeals = deals.filter(deal => !deal._deleted)
    const hiddenCount = deals.length - activeDeals.length
    if (hiddenCount > 0) {
      console.log(`🗑️ Hiding ${hiddenCount} soft-deleted deal(s)`)
    }

    console.log('Sample deal after mapping:', activeDeals[0])
    return activeDeals
  } catch (error) {
    console.error('Error fetching deals from Google Sheets:', error)
    throw error
  }
}

export const fetchPayoutEvents = async () => {
  if (USE_MOCK_DATA) {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 500))
    return mockPayoutEvents
  }

  try {
    const spreadsheetId = import.meta.env.VITE_GOOGLE_SHEETS_SPREADSHEET_ID
    const sheetName = import.meta.env.VITE_GOOGLE_SHEETS_PAYOUT_EVENTS_TAB || 'Payout Events'
    const apiKey = import.meta.env.VITE_GOOGLE_SHEETS_API_KEY

    // URL encode the sheet name to handle spaces and special characters
    const encodedSheetName = encodeURIComponent(sheetName)
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodedSheetName}?key=${apiKey}`

    console.log('Fetching payout events from:', sheetName)

    const response = await fetch(url)
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error('API Error Response:', errorData)
      throw new Error(`Failed to fetch payout events: ${response.statusText} - ${errorData.error?.message || 'Unknown error'}`)
    }

    const data = await response.json()
    const rows = data.values

    if (!rows || rows.length === 0) {
      console.warn('No data found in Payout Events sheet')
      return []
    }

    console.log(`✅ Found ${rows.length - 1} payout events in Google Sheets`)

    // First row is headers
    const headers = rows[0].map(h => h.toLowerCase().replace(/\s+/g, '_'))

    console.log('Payout Events headers:', headers)

    // Convert rows to objects - exact values from sheet, no calculations
    // Sheet columns by INDEX (0-based):
    // 0: History KeyID, 1: Order ID, 2: SubID, 3: Consumer Unique ID, 4: Client Name,
    // 5: Amount, 6: Principal Applied, 7: Fee Applied, 8: Transaction Date, 9: Processed Date,
    // 10: QBO Principal JE, 11: QBO Fee JE, 12: Match Method, 13: Auth Code, 14: Error,
    // 15: Transaction Type (Debit / Settlement / Return)
    // 16: Reference Key ID (used by Settlement & Return rows to match with the Debit's History Key ID)
    // 17: Manual Status Override, 18: Deleted (col S) — TRUE means soft-deleted; hidden from the app

    // STEP 1: Build maps from all confirmation rows (rows WITH a Reference Key ID).
    // A confirmation's Reference Key ID matches the original Debit's History Key ID.
    // The confirmation row's Transaction Type (col 15) tells us the outcome:
    //   - "Settlement" → the Debit cleared → that Debit is Settled
    //   - "Return"     → the Debit bounced/was returned → that Debit is Returned
    const settledDateMap = new Map()
    const returnedDateMap = new Map()
    rows.slice(1).forEach(row => {
      const referenceKeyId = (row[16] || '').trim()
      if (!referenceKeyId) return
      const confirmationType = (row[15] || '').toLowerCase()
      if (confirmationType.includes('return')) {
        returnedDateMap.set(referenceKeyId, row[8] || '')
      } else {
        settledDateMap.set(referenceKeyId, row[8] || '')
      }
    })

    // STEP 2: Only keep Debit rows (rows WITHOUT a Reference Key ID)
    // Rows WITH a Reference Key ID are settlement confirmations → hide them
    // Mark Debit as Settled if its History Key ID appears in settledDateMap
    const events = rows.slice(1)
      .map((row, index) => {
        // Skip soft-deleted transactions (col S / index 18) — e.g. rows whose deal was deleted
        if (isDeletedFlag(row[18])) return null

        const referenceKeyId = (row[16] || '').trim()

        // If this row has a Reference Key ID, it's a settlement/return confirmation → skip it
        if (referenceKeyId) return null

        const historyKeyId = (row[0] || '').trim()

        // A Return confirmation takes precedence over a Settlement one
        const isReturnedByMatch = historyKeyId && returnedDateMap.has(historyKeyId)
        const returnDate = isReturnedByMatch ? returnedDateMap.get(historyKeyId) : ''

        const isSettledByMatch = historyKeyId && settledDateMap.has(historyKeyId)
        const settlementDate = isSettledByMatch ? settledDateMap.get(historyKeyId) : ''

        // Column R (index 17) = Manual Status Override
        const manualStatusOverride = (row[17] || '').toLowerCase().trim()
        const isReturnedByOverride = manualStatusOverride === 'returned' || manualStatusOverride === 'return'
        const isSettledByOverride = manualStatusOverride === 'settled'

        const isReturnedFinal = isReturnedByMatch || isReturnedByOverride
        const isSettledFinal = (isSettledByMatch || isSettledByOverride) && !isReturnedFinal

        // "Future Initial Billing" rows are Actum's notice that a billing has been
        // SCHEDULED — no money has moved. The real charge arrives later as its own
        // Debit row (new History Key ID) with its own Settlement. Show the notice as
        // "Scheduled" — never Pending, and never counted toward Paid or any totals.
        const isFutureType = (row[15] || '').toLowerCase().trim().startsWith('future')
        const isScheduled = isFutureType && !isSettledFinal && !isReturnedFinal

        return {
          id: index + 1,
          history_keyid: row[0] || '',
          order_id: row[1] || '',
          sub_id: row[2] || '',
          consumer_unique_id: row[3] || '',
          client_name: row[4] || '',
          amount: parseNumber(row[5]),
          principal_applied: parseNumber(row[6]),
          fee_applied: parseNumber(row[7]),
          transaction_date: row[8] || '',
          processed_date: row[9] || '',
          qbo_principal_je: row[10] || '',
          qbo_fee_je: row[11] || '',
          match_method: row[12] || '',
          auth_code: row[13] || '',
          error: row[14] || '',
          transaction_type: row[15] || '',
          reference_key_id: '',

          isPending: !isSettledFinal && !isReturnedFinal && !isScheduled,
          isSettled: isSettledFinal,
          isReturned: isReturnedFinal,
          isScheduled,
          paymentStatus: isReturnedFinal ? 'returned' : (isSettledFinal ? 'settled' : (isScheduled ? 'scheduled' : 'pending')),
          settlementDate: settlementDate || '',
          returnDate: returnDate || '',

          date: row[8] || '',
          type: 'Credit',
          client: row[4] || '',
          principalApplied: parseNumber(row[6]),
          feeApplied: parseNumber(row[7]),
          description: row[12] || 'Payment'
        }
      })
      .filter(event => event !== null)

    console.log(`✅ Payout events: ${events.length}, Settled: ${events.filter(e => e.isSettled).length}, Pending: ${events.filter(e => e.isPending).length}, Returned: ${events.filter(e => e.isReturned).length}, Scheduled: ${events.filter(e => e.isScheduled).length}`)
    return events
  } catch (error) {
    console.error('Error fetching payout events from Google Sheets:', error)
    throw error
  }
}

// Update a transaction in the Payout Events sheet via Google Apps Script Web App
const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbwcQQ8bPruw8NxmFNWV13FFhR3Ep0_6JyBcSh6wuA4TwTTLDZyYF5E2pDphaAqCX08/exec'

export const updatePayoutEvent = async (historyKeyId, updates) => {
  try {
    // mode: 'no-cors' is required for Google Apps Script from a real domain.
    // The request is still sent and the sheet is updated — we just can't read the response.
    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'updatePayoutEvent',
        historyKeyId,
        updates: {
          clientName: updates.client,
          amount: updates.amount,
          principalApplied: updates.principalApplied,
          feeApplied: updates.feeApplied,
          matchMethod: updates.description,
          error: updates.error,
          status: updates.status   // 'Settled', 'Pending' or 'Returned' → written to column R
        }
      })
    })

    // Response is opaque with no-cors — if no error was thrown, the request reached Apps Script
    return { success: true }
  } catch (error) {
    console.error('Error updating payout event:', error)
    throw error
  }
}

// Mark a deal as Paid in Full via off-platform payment (Zelle / Wire / Check / Cash).
// Appends a manual settled row to Payout Events so the waterfall math includes the payoff,
// AND updates the deal's Status cell to "PaidOff" in the Deals sheet.
export const markDealAsPaid = async (deal, payment) => {
  try {
    const historyKeyId = `MANUAL-${Date.now()}`
    const payload = {
      action: 'markDealPaidInFull',
      historyKeyId,
      deal: {
        qbo_customer_id: deal.qbo_customer_id || '',
        qbo_customer_name: deal.qbo_customer_name || '',
        client_name: deal.client_name || '',
        contract_id: deal.contract_id || '',
        deal_id: deal.deal_id || '',
        actum_merchant_id: deal.actum_merchant_id || ''
      },
      payment: {
        amount: Number(payment.amount) || 0,
        method: payment.method || 'Zelle',
        note: payment.note || '',
        date: payment.date || new Date().toISOString().slice(0, 10),
        discount: Number(payment.discount) || 0
      }
    }

    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    })

    return { success: true, historyKeyId }
  } catch (error) {
    console.error('Error marking deal as paid:', error)
    throw error
  }
}

// Record a PARTIAL manual payment (Zelle / Wire / Check / Cash) toward a deal.
// Unlike markDealAsPaid, this never changes the deal's Status and never applies a
// discount — it only appends one settled manual row to Payout Events. The waterfall
// (applyWaterfallVerification) then counts it toward Paid / Balance on the next fetch,
// and flips the deal to PaidOff by itself once total paid reaches the payback.
export const recordPartialPayment = async (deal, payment) => {
  try {
    const historyKeyId = `MANUAL-${Date.now()}`
    const payload = {
      action: 'recordPartialPayment',
      historyKeyId,
      deal: {
        qbo_customer_id: deal.qbo_customer_id || '',
        qbo_customer_name: deal.qbo_customer_name || '',
        client_name: deal.client_name || '',
        contract_id: deal.contract_id || '',
        deal_id: deal.deal_id || '',
        actum_merchant_id: deal.actum_merchant_id || ''
      },
      payment: {
        amount: Number(payment.amount) || 0,
        method: payment.method || 'Zelle',
        note: payment.note || '',
        date: payment.date || new Date().toISOString().slice(0, 10)
      }
    }

    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    })

    return { success: true, historyKeyId }
  } catch (error) {
    console.error('Error recording partial payment:', error)
    throw error
  }
}

// Update a deal's core terms (loan amount, payback amount, origination amount,
// per-transaction payment, funded date, payment frequency) via the Apps Script Web App.
// Only the raw sheet-backed fields are editable here — Paid, Fee, Status, Progress and
// Balance are always recomputed by applyWaterfallVerification from Payout Events on the
// next fetch, so they are never sent/written directly.
export const updateDeal = async (deal, updates) => {
  try {
    const payload = {
      action: 'updateDeal',
      deal: {
        qbo_customer_id: deal.qbo_customer_id || '',
        qbo_customer_name: deal.qbo_customer_name || '',
        client_name: deal.client_name || '',
        contract_id: deal.contract_id || '',
        deal_id: deal.deal_id || '',
        actum_merchant_id: deal.actum_merchant_id || ''
      },
      updates
    }

    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    })

    return { success: true }
  } catch (error) {
    console.error('Error updating deal:', error)
    throw error
  }
}

// Add a brand-new deal via the Apps Script Web App. Appends a row to the Deals
// sheet with Principal Collected = $0, Fee Collected = $0, Status = Active,
// Deleted = FALSE — it shows up immediately and starts collecting through the
// normal waterfall like any other deal, same as everything else on this page.
export const addDeal = async (deal) => {
  try {
    const payload = {
      action: 'addDeal',
      deal: {
        qbo_customer_id: deal.qbo_customer_id || '',
        client_name: deal.client_name || '',
        contract_id: deal.contract_id || '',
        deal_id: deal.deal_id || '',
        actum_merchant_id: deal.actum_merchant_id || '',
        customer_email: deal.customer_email || '',
        purchase_price: Number(deal.purchase_price) || 0,
        receivables_purchased_amount: Number(deal.receivables_purchased_amount) || 0,
        syndicated_amount_origination: Number(deal.syndicated_amount_origination) || 0,
        last_payment_amount: Number(deal.last_payment_amount) || 0,
        funded_date: deal.funded_date || '',
        payment_frequency: deal.payment_frequency || 'Business Day'
      }
    }

    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    })

    return { success: true }
  } catch (error) {
    console.error('Error adding deal:', error)
    throw error
  }
}

// Soft-delete a deal (whole customer) AND all of its related transactions.
// Does NOT remove rows from the sheet — the Apps Script sets a "Deleted" flag to TRUE
// on the deal's row in the Deals sheet and on every matching Payout Events row.
// fetchDealsData / fetchPayoutEvents then hide anything where Deleted is TRUE.
export const deleteDeal = async (deal) => {
  try {
    const payload = {
      action: 'deleteDeal',
      deal: {
        qbo_customer_id: deal.qbo_customer_id || '',
        qbo_customer_name: deal.qbo_customer_name || '',
        client_name: deal.client_name || '',
        contract_id: deal.contract_id || '',
        deal_id: deal.deal_id || '',
        actum_merchant_id: deal.actum_merchant_id || ''
      }
    }

    await fetch(APPS_SCRIPT_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(payload)
    })

    return { success: true }
  } catch (error) {
    console.error('Error deleting deal:', error)
    throw error
  }
}
