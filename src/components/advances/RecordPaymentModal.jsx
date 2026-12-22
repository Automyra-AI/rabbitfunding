import { useState, useMemo } from 'react'
import { X, Coins, DollarSign, Calendar, FileText, Wallet, CreditCard, Banknote, CheckCircle, XCircle, Save, Briefcase, AlertTriangle } from 'lucide-react'
import { formatCurrency, parseDate } from '../../utils/calculations'
import { recordPartialPayment } from '../../services/googleSheets'

const METHODS = [
  { value: 'Zelle', label: 'Zelle', icon: Wallet },
  { value: 'Wire', label: 'Wire', icon: CreditCard },
  { value: 'Check', label: 'Check', icon: Banknote },
  { value: 'Cash', label: 'Cash', icon: DollarSign },
  { value: 'Other', label: 'Other', icon: FileText }
]

// Payments recorded in this browser session that may not be in the sheet yet
// (the sheet only shows up on the next refetch). Used to catch double entries.
const recentSubmissions = []
const RECENT_WINDOW_MS = 10 * 60 * 1000

const toDayKey = (value) => {
  const d = parseDate(value)
  if (d.getTime() === 0) return ''
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

const RecordPaymentModal = ({ deal, payoutEvents = [], onClose, onSuccess }) => {
  const totalPayback = deal?.totalPayback || deal?.receivables_purchased_amount || 0
  const amountPaid = deal?.amountPaid ?? ((deal?.principal_collected || 0) + (deal?.fee_collected || 0))
  const remainingBalance = Math.max(0, totalPayback - amountPaid)

  const today = new Date().toISOString().slice(0, 10)

  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Zelle')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(today)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [confirmDuplicate, setConfirmDuplicate] = useState(false)

  const parsedAmount = useMemo(() => Math.round((parseFloat(amount) || 0) * 100) / 100, [amount])
  const overpays = parsedAmount > remainingBalance + 0.005
  const balanceAfter = Math.max(0, remainingBalance - parsedAmount)
  const clearsBalance = parsedAmount > 0 && !overpays && balanceAfter < 0.005

  // Same deal + same amount + same day already logged as a manual payment?
  const duplicate = useMemo(() => {
    if (!deal || parsedAmount <= 0 || !date) return null
    const names = [deal.client_name, deal.qbo_customer_name]
      .map(n => (n || '').toLowerCase().trim())
      .filter(Boolean)
    const inSheet = payoutEvents.find(e =>
      String(e.history_keyid || '').startsWith('MANUAL-') &&
      names.includes((e.client_name || e.client || '').toLowerCase().trim()) &&
      Math.abs((e.amount || 0) - parsedAmount) < 0.005 &&
      toDayKey(e.transaction_date || e.date) === date
    )
    if (inSheet) return { when: inSheet.transaction_date || inSheet.date, source: 'sheet' }
    const now = Date.now()
    const inSession = recentSubmissions.find(s =>
      now - s.at < RECENT_WINDOW_MS &&
      names.includes(s.name) &&
      Math.abs(s.amount - parsedAmount) < 0.005 &&
      s.date === date
    )
    if (inSession) return { when: date, source: 'session' }
    return null
  }, [deal, payoutEvents, parsedAmount, date])

  const isValid = parsedAmount > 0 && !overpays && method && date && (!duplicate || confirmDuplicate)

  if (!deal) return null

  const handleSubmit = async () => {
    if (!isValid || saving) return
    setSaving(true)
    setStatus(null)
    setErrorMsg('')
    try {
      await recordPartialPayment(deal, { amount: parsedAmount, method, note, date })
      recentSubmissions.push({
        at: Date.now(),
        name: (deal.client_name || deal.qbo_customer_name || '').toLowerCase().trim(),
        amount: parsedAmount,
        date
      })
      setStatus('success')
      setTimeout(() => {
        onSuccess?.()
        onClose()
      }, 1500)
    } catch (err) {
      setStatus('error')
      setErrorMsg(err.message || 'Failed to record payment')
      setSaving(false)
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 animate-fadeIn"
        onClick={saving ? undefined : onClose}
      />

      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-hidden animate-fadeIn"
          onClick={e => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b bg-indigo-50 border-indigo-200">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="p-2 rounded-lg bg-indigo-200">
                  <Coins className="h-5 w-5 text-indigo-700" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-gray-900">Record Partial Payment</h2>
                  <div className="flex items-center space-x-2 mt-0.5">
                    <Briefcase className="h-3.5 w-3.5 text-gray-500" />
                    <span className="text-xs text-gray-700 font-medium">
                      {deal.qbo_customer_name || deal.client_name}
                    </span>
                  </div>
                </div>
              </div>
              <button
                onClick={onClose}
                disabled={saving}
                className="p-2 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-white/80 transition-all disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="px-5 py-4 overflow-y-auto max-h-[60vh] space-y-4">
            {/* Deal summary */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs font-medium text-gray-500 uppercase mb-1">Payback</p>
                <p className="text-sm font-bold text-gray-900">{formatCurrency(totalPayback)}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-xs font-medium text-gray-500 uppercase mb-1">Already Paid</p>
                <p className="text-sm font-bold text-blue-600">{formatCurrency(amountPaid)}</p>
              </div>
              <div className="bg-orange-50 rounded-lg p-3 border border-orange-100">
                <p className="text-xs font-medium text-orange-600 uppercase mb-1">Remaining</p>
                <p className="text-sm font-bold text-orange-700">{formatCurrency(remainingBalance)}</p>
              </div>
            </div>

            {/* Amount */}
            <div>
              <label className="flex items-center space-x-1.5 mb-1.5">
                <DollarSign className="h-3.5 w-3.5 text-gray-400" />
                <span className="text-xs font-medium text-gray-500 uppercase">Amount Received</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                autoFocus
                placeholder="0.00"
                value={amount}
                onChange={e => { setAmount(e.target.value); setConfirmDuplicate(false) }}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
              />
              {parsedAmount > 0 && !overpays && (
                <p className="mt-1.5 text-xs text-gray-600">
                  Balance after this payment: <span className="font-semibold text-gray-900">{formatCurrency(balanceAfter)}</span>
                  {clearsBalance
                    ? ' — this clears the balance, so the deal will show as Paid Off.'
                    : ' — the deal stays Active.'}
                </p>
              )}
              {overpays && (
                <p className="mt-1.5 text-xs text-red-600">
                  This is more than the remaining balance ({formatCurrency(remainingBalance)}).
                  To settle the deal early or with a discount, use “Mark as Paid in Full” instead.
                </p>
              )}
            </div>

            {/* Possible duplicate */}
            {duplicate && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                <div className="flex items-start space-x-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-900">
                    A {formatCurrency(parsedAmount)} manual payment for this deal on this date was already
                    {duplicate.source === 'sheet' ? ' recorded.' : ' submitted a few minutes ago.'} Is this a second, separate payment?
                  </p>
                </div>
                <label className="flex items-center space-x-2 text-xs text-amber-900 font-medium">
                  <input
                    type="checkbox"
                    checked={confirmDuplicate}
                    onChange={e => setConfirmDuplicate(e.target.checked)}
                    className="rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>Yes, record it as an additional payment</span>
                </label>
              </div>
            )}

            {/* Method */}
            <div>
              <label className="flex items-center space-x-1.5 mb-1.5">
                <Wallet className="h-3.5 w-3.5 text-gray-400" />
                <span className="text-xs font-medium text-gray-500 uppercase">Payment Method</span>
              </label>
              <div className="grid grid-cols-5 gap-2">
                {METHODS.map(m => {
                  const Icon = m.icon
                  const active = method === m.value
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setMethod(m.value)}
                      className={`flex flex-col items-center space-y-1 py-2 px-2 rounded-lg text-xs font-semibold transition-all ${
                        active
                          ? 'bg-indigo-500 text-white shadow-md'
                          : 'bg-white text-gray-500 border border-gray-300 hover:bg-indigo-50 hover:text-indigo-600 hover:border-indigo-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{m.label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Date */}
            <div>
              <label className="flex items-center space-x-1.5 mb-1.5">
                <Calendar className="h-3.5 w-3.5 text-gray-400" />
                <span className="text-xs font-medium text-gray-500 uppercase">Payment Date</span>
              </label>
              <input
                type="date"
                value={date}
                onChange={e => { setDate(e.target.value); setConfirmDuplicate(false) }}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all"
              />
            </div>

            {/* Note */}
            <div>
              <label className="flex items-center space-x-1.5 mb-1.5">
                <FileText className="h-3.5 w-3.5 text-gray-400" />
                <span className="text-xs font-medium text-gray-500 uppercase">Reference / Note (optional)</span>
              </label>
              <textarea
                value={note}
                onChange={e => setNote(e.target.value)}
                rows={2}
                placeholder="e.g. Zelle confirmation #XYZ123 or payer name"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all resize-none"
              />
            </div>
          </div>

          {/* Status */}
          {status === 'success' && (
            <div className="mx-5 mb-0 px-3 py-2 bg-green-50 border border-green-200 rounded-lg flex items-center space-x-2">
              <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
              <span className="text-sm text-green-700 font-medium">
                Payment recorded — Google Sheet will update shortly.
              </span>
            </div>
          )}
          {status === 'error' && (
            <div className="mx-5 mb-0 px-3 py-2 bg-red-50 border border-red-200 rounded-lg flex items-center space-x-2">
              <XCircle className="h-4 w-4 text-red-600 flex-shrink-0" />
              <span className="text-sm text-red-700 font-medium">{errorMsg}</span>
            </div>
          )}

          {/* Footer */}
          <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
            <button
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-gray-600 hover:text-gray-800 hover:bg-gray-200 rounded-lg transition-all disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              disabled={!isValid || saving || status === 'success'}
              className="flex items-center space-x-2 px-5 py-2 bg-gradient-to-r from-indigo-500 to-indigo-600 text-white text-sm font-semibold rounded-lg shadow-md hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Record Payment'}</span>
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

export default RecordPaymentModal
