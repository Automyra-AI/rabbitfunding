// Default Factor Rate for MCA deals (fallback if not calculated)
const DEFAULT_FACTOR_RATE = 1.536

export const calculateStats = (deals, payoutEvents) => {
  if (!deals || deals.length === 0) {
    return {
      syndicatedAmount: 0,
      syndicatedAmountOrigination: 0,
      totalPayback: 0,
      amountPaid: 0,
      remainingBalance: 0,
      interestEarned: 0,
      factorRate: DEFAULT_FACTOR_RATE,
      totalTransactions: 0,
      remainingTransactions: 0,
      paidBackPercent: 0,
      activeDeals: 0,
      totalDeals: 0,
      avgPaymentPerTransaction: 0
    }
  }

  // Sum exact values from Deals sheet
  // Syndicated Amount = Purchase Price (what we funded)
  const syndicatedAmount = deals.reduce((sum, deal) => sum + (deal.purchase_price || deal.principal_advanced || 0), 0)

  // Syndicated Amount - Origination (from sheet column)
  const syndicatedAmountOrigination = deals.reduce((sum, deal) => sum + (deal.syndicated_amount_origination || 0), 0)

  // Total Payback = Receivables Purchased Amount (from sheet - what customer must pay back)
  const totalPayback = deals.reduce((sum, deal) => sum + (deal.receivables_purchased_amount || 0), 0)

  // Amount Paid = Principal Collected (what customer has paid back)
  const amountPaid = deals.reduce((sum, deal) => sum + (deal.principal_collected || 0), 0)

  // Get last payment amount for average transaction size
  const lastPaymentAmounts = deals.map(deal => deal.last_payment_amount || 0).filter(amt => amt > 0)
  const avgPaymentPerTransaction = lastPaymentAmounts.length > 0
    ? lastPaymentAmounts.reduce((sum, amt) => sum + amt, 0) / lastPaymentAmounts.length
    : 0

  // Factor Rate = Total Payback / Syndicated Amount (calculated from actuals)
  const factorRate = syndicatedAmount > 0 ? totalPayback / syndicatedAmount : DEFAULT_FACTOR_RATE

  // Interest Earned = Total Payback - Syndicated Amount
  const interestEarned = totalPayback - syndicatedAmount

  // Remaining Balance = Total Payback - Amount Paid (ensure not negative)
  const remainingBalance = Math.max(0, totalPayback - amountPaid)

  // Calculate total and remaining transactions per deal then sum
  let totalTransactions = 0
  let remainingTransactions = 0

  deals.forEach(deal => {
    const dealPayback = deal.receivables_purchased_amount || 0
    const dealPaid = deal.principal_collected || 0
    const dealRemaining = Math.max(0, dealPayback - dealPaid)
    const dealPaymentAmount = deal.last_payment_amount || 0

    if (dealPaymentAmount > 0 && dealPayback > 0) {
      // Total transactions for this deal
      totalTransactions += Math.ceil(dealPayback / dealPaymentAmount)
      // Remaining transactions for this deal (only if there's remaining balance)
      if (dealRemaining > 0) {
        remainingTransactions += Math.ceil(dealRemaining / dealPaymentAmount)
      }
    }
  })

  // Paid Back % = (Amount Paid / Total Payback) × 100
  const paidBackPercent = totalPayback > 0
    ? (amountPaid / totalPayback) * 100
    : 0

  // Count active deals
  const activeDeals = deals.filter(deal =>
    deal.status?.toLowerCase() === 'active'
  ).length

  // Total payments from payout events
  const totalPaymentsCount = payoutEvents ? payoutEvents.filter(e => !e.isScheduled).length : 0

  return {
    // MCA Core Metrics
    syndicatedAmount,              // Total funded amount (Purchase Price)
    syndicatedAmountOrigination,   // Syndicated Amount - Origination (from sheet)
    totalPayback,                  // What customer must pay back (Receivables Purchased Amount)
    amountPaid,                    // What customer has already paid
    remainingBalance,              // What's left to collect
    interestEarned,                // Profit (Payback - Syndicated)
    factorRate,                    // Calculated: Receivables Purchased / Purchase Price

    // Transaction Metrics
    totalTransactions,             // Total number of payments needed
    remainingTransactions,         // Payments still needed
    avgPaymentPerTransaction,      // Average payment per transaction
    totalPaymentsCount,            // Actual payments received (from payout events)

    // Performance Metrics
    paidBackPercent,               // Collection rate
    activeDeals,
    totalDeals: deals.length
  }
}

export const formatCurrency = (amount, compact = false) => {
  if (amount == null || isNaN(amount)) return '$0'
  if (compact) {
    if (Math.abs(amount) >= 1000000) {
      return `$${(amount / 1000000).toFixed(1)}M`
    }
    if (Math.abs(amount) >= 1000) {
      return `$${(amount / 1000).toFixed(1)}K`
    }
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(amount)
}

export const formatPercentage = (value, decimals = 1) => {
  if (value == null || isNaN(value)) return '0%'
  return `${value.toFixed(decimals)}%`
}

// Parse date strings like "JAN 13, 2026 02:01PM", "2026-02-18", "02/17/2026" into a Date object
export const parseDate = (dateString) => {
  if (!dateString) return new Date(0)

  try {
    const str = String(dateString).trim()

    // Strip time portion: "02:01PM", " 02:01 PM", "02:01AM" etc.
    const dateOnly = str
      .replace(/\s*\d{1,2}:\d{2}\s*(AM|PM)/i, '')  // "JAN 13, 2026 02:01PM" -> "JAN 13, 2026"
      .replace(/\s*\d{1,2}:\d{2}:\d{2}/i, '')       // "2026-02-18 05:31:21" -> "2026-02-18"
      .trim()

    // Try parsing the cleaned date
    const date = new Date(dateOnly)
    if (!isNaN(date.getTime())) return date

    // Try the original string as-is
    const fallback = new Date(str)
    if (!isNaN(fallback.getTime())) return fallback

    return new Date(0)
  } catch {
    return new Date(0)
  }
}

export const formatDate = (dateString) => {
  if (!dateString) return '-'

  try {
    const date = parseDate(dateString)
    if (date.getTime() === 0) {
      // If parsing fails, return the original string without time
      const dateOnly = String(dateString).replace(/\s+\d{1,2}:\d{2}\s*(AM|PM)/i, '').trim()
      return dateOnly || dateString
    }

    return new Intl.DateTimeFormat('en-US', {
      month: 'numeric',
      day: 'numeric',
      year: '2-digit'
    }).format(date)
  } catch (err) {
    return dateString
  }
}

export const formatDateForCSV = (dateString) => {
  if (!dateString) return ''

  try {
    // Handle format like "JAN 13, 2026 02:01PM"
    const dateOnly = dateString.replace(/\s+\d{1,2}:\d{2}(AM|PM)/i, '').trim()

    const date = new Date(dateOnly)
    if (isNaN(date.getTime())) {
      return dateOnly || dateString
    }

    // Return MM/DD/YYYY format for CSV (Excel-friendly)
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${month}/${day}/${year}`
  } catch (err) {
    return dateString
  }
}

export const formatNumber = (num, decimals = 0) => {
  if (num == null || isNaN(num)) return '0'
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(num)
}

export const calculatePaybackPercentage = (paidBack, tcp) => {
  if (!tcp || tcp === 0) return 0
  return (paidBack / tcp) * 100
}

export const getStatusBadgeClass = (status) => {
  return status?.toLowerCase() === 'active' ? 'badge-active' : 'badge-closed'
}

export const getProgressBarClass = (percentage) => {
  return percentage >= 100 ? 'progress-bar-fill-complete' : 'progress-bar-fill-partial'
}

/**
 * Apply MCA waterfall logic to payout events and independently calculate
 * principal_collected, fee_collected, and status per deal.
 *
 * Waterfall rule (same as N8N):
 *   principal_applied = min(payment_amount, principal_remaining)
 *   fee_applied       = payment_amount - principal_applied
 *
 * IMPORTANT: A debit only counts when its settlement has arrived.
 *   - Settled debits (isSettled === true) → waterfall applied, counted toward principal
 *   - Pending debits (isSettled === false) → shown in ledger but principal/fee = $0
 *
 * Processes settled debits in chronological order per client.
 * Returns { verifiedDeals, verifiedEvents }
 */
/**
 * Link each payout event to its deal when the client NAME doesn't match.
 *
 * Actum often spells the customer differently from the Deals sheet
 * (e.g. "AMERICAN DOCK AND DREDGE" vs "American Dock and Dredge, LLC"), and every
 * screen joins events to deals by exact name, so those transactions silently
 * dropped out of the deal. The event's Consumer Unique ID (Payout Events col D) is
 * the deal's Actum Merchant ID (Deals col E), so use that as the fallback key.
 *
 * - Events whose name already matches a deal are left exactly as they are.
 * - Otherwise, if the Consumer Unique ID belongs to exactly ONE deal, the event's
 *   client name is set to that deal's name (the sheet's original name is kept in
 *   original_client_name). If it matches none or several deals, nothing changes.
 */
export const linkEventsToDeals = (deals, payoutEvents) => {
  const norm = (s) => String(s || '').toLowerCase().trim()

  const dealNames = new Set()
  const dealsByMerchant = new Map()
  deals.forEach(deal => {
    if (norm(deal.client_name)) dealNames.add(norm(deal.client_name))
    if (norm(deal.qbo_customer_name)) dealNames.add(norm(deal.qbo_customer_name))
    const merchantId = norm(deal.actum_merchant_id)
    if (merchantId) dealsByMerchant.set(merchantId, [...(dealsByMerchant.get(merchantId) || []), deal])
  })

  return payoutEvents.map(event => {
    if (dealNames.has(norm(event.client_name))) return event
    const matches = dealsByMerchant.get(norm(event.consumer_unique_id)) || []
    if (matches.length !== 1) return event
    const dealName = matches[0].client_name || matches[0].qbo_customer_name
    return {
      ...event,
      client_name: dealName,
      client: dealName,
      original_client_name: event.client_name,
      linked_by: 'actum_merchant_id'
    }
  })
}

export const applyWaterfallVerification = (deals, payoutEvents) => {
  // Group events by client key (lowercase trimmed)
  // Scheduled ("Future Initial Billing") rows are not payments → never in the waterfall
  const eventsByClient = {}
  payoutEvents.forEach(event => {
    if (event.isScheduled) return
    const key = (event.client_name || event.client || '').toLowerCase().trim()
    if (!key) return
    if (!eventsByClient[key]) eventsByClient[key] = []
    eventsByClient[key].push(event)
  })

  // Build deal lookup by client name AND qbo_customer_name
  const dealByClient = {}
  deals.forEach(deal => {
    const key1 = (deal.client_name || '').toLowerCase().trim()
    const key2 = (deal.qbo_customer_name || '').toLowerCase().trim()
    if (key1) dealByClient[key1] = deal
    if (key2 && key2 !== key1) dealByClient[key2] = deal
  })

  // Store calculated values per event id
  const verifiedEventMap = new Map()
  // Store calculated totals per client
  const verifiedDealStats = {}

  for (const [clientKey, events] of Object.entries(eventsByClient)) {
    const deal = dealByClient[clientKey]
    if (!deal) continue

    const principalAdvanced = deal.purchase_price || deal.principal_advanced || 0

    // Simple: settled rows get counted, pending rows don't
    const settledEvents = events.filter(e => e.isSettled)
    const pendingEvents = events.filter(e => !e.isSettled)

    // Sort settled oldest first for correct waterfall
    const sorted = [...settledEvents].sort((a, b) => {
      const dateA = parseDate(a.transaction_date || a.date).getTime()
      const dateB = parseDate(b.transaction_date || b.date).getTime()
      if (dateA !== dateB) return dateA - dateB
      return (a.history_keyid || '').localeCompare(b.history_keyid || '')
    })

    let cumulativePrincipal = 0
    let cumulativeFee = 0

    // Waterfall: apply each settled payment to principal first, then fee
    sorted.forEach(event => {
      const amount = event.amount || 0
      const principalRemaining = Math.max(0, principalAdvanced - cumulativePrincipal)
      const principalApplied = Math.min(amount, principalRemaining)
      const feeApplied = Math.round((amount - principalApplied) * 100) / 100

      cumulativePrincipal += principalApplied
      cumulativeFee += feeApplied

      verifiedEventMap.set(event.id, {
        principalApplied,
        feeApplied,
        cumulativePrincipal,
        cumulativeFee
      })
    })

    // Pending rows = $0
    pendingEvents.forEach(event => {
      verifiedEventMap.set(event.id, {
        principalApplied: 0,
        feeApplied: 0,
        cumulativePrincipal,
        cumulativeFee
      })
    })

    // PaidOff = total paid (principal + fees) >= total payback amount
    const totalPayback = deal.receivables_purchased_amount || 0
    const totalPaid = cumulativePrincipal + cumulativeFee
    const isPaidOff = totalPayback > 0 && totalPaid >= totalPayback

    verifiedDealStats[clientKey] = {
      principal_collected: Math.round(cumulativePrincipal * 100) / 100,
      fee_collected: Math.round(cumulativeFee * 100) / 100,
      status: isPaidOff ? 'PaidOff' : 'Active',
      totalDebits: events.length,
      settledDebits: settledEvents.length,
      pendingDebits: pendingEvents.length,
      totalAmount: events.reduce((s, e) => s + (e.amount || 0), 0),
      settledAmount: settledEvents.reduce((s, e) => s + (e.amount || 0), 0)
    }
  }

  // Apply verified values to payout events
  const verifiedEvents = payoutEvents.map(event => {
    const verified = verifiedEventMap.get(event.id)
    if (verified) {
      return {
        ...event,
        principal_applied: verified.principalApplied,
        fee_applied: verified.feeApplied,
        principalApplied: verified.principalApplied,
        feeApplied: verified.feeApplied
      }
    }
    return event
  })

  // Apply verified values to deals, keep sheet originals for reference
  const verifiedDeals = deals.map(deal => {
    const key1 = (deal.client_name || '').toLowerCase().trim()
    const key2 = (deal.qbo_customer_name || '').toLowerCase().trim()
    const verified = verifiedDealStats[key1] || verifiedDealStats[key2]
    if (verified) {
      return {
        ...deal,
        // Override with app-calculated values
        principal_collected: verified.principal_collected,
        fee_collected: verified.fee_collected,
        status: verified.status,
        // Store sheet originals so UI can compare
        _sheet_principal_collected: deal.principal_collected,
        _sheet_fee_collected: deal.fee_collected,
        _sheet_status: deal.status,
        _verified: true,
        _verification: {
          totalDebits: verified.totalDebits,
          settledDebits: verified.settledDebits,
          pendingDebits: verified.pendingDebits,
          totalAmount: verified.totalAmount,
          settledAmount: verified.settledAmount,
          sheetMatch: Math.abs(deal.principal_collected - verified.principal_collected) < 1
        }
      }
    }
    return { ...deal, _verified: false }
  })

  return { verifiedDeals, verifiedEvents }
}

// Add N business days (Mon-Fri) to a date, skipping weekends
export const addBusinessDays = (startDate, businessDays) => {
  const result = new Date(startDate)
  let added = 0
  const days = Math.ceil(businessDays)
  while (added < days) {
    result.setDate(result.getDate() + 1)
    const day = result.getDay()
    if (day !== 0 && day !== 6) added++ // Skip Sunday(0) and Saturday(6)
  }
  return result
}

// Calculate projected completion date for a deal based on remaining balance and payment amount
// deal: the deal object from Deals sheet
// avgPaymentOverride: fallback avg calculated from actual payout events for this client
export const getProjectedCompletionDate = (deal, avgPaymentOverride = null) => {
  if (!deal) return null

  const remaining = Math.max(0,
    (deal.receivables_purchased_amount || 0) - (deal.principal_collected || 0)
  )
  if (remaining <= 0) return null // Already fully paid off

  const paymentAmount =
    (deal.last_payment_amount > 0 ? deal.last_payment_amount :
     avgPaymentOverride) || 0

  if (paymentAmount <= 0) return null

  const frequency = (deal.payment_frequency || 'Business Day').toLowerCase()
  const remainingPayments = Math.ceil(remaining / paymentAmount)

  if (frequency === 'weekly') {
    return addBusinessDays(new Date(), remainingPayments * 5)
  } else if (frequency === 'monthly') {
    return addBusinessDays(new Date(), remainingPayments * 21)
  } else {
    return addBusinessDays(new Date(), remainingPayments)
  }
}
