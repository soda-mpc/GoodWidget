import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWallet } from '@goodwidget/core'
import type { EIP1193Provider } from 'viem'
import { formatUnits, parseUnits } from 'viem'
import {
  SodaClient,
  createBubbleProxyClient,
  createLocalUserKeyStore,
  type BubbleSettings,
  type ConfidentialTokenPair,
  type TokenBalances,
} from './soda'

export type PrivateAction = 'shield' | 'send' | 'unshield'

export interface ActionOutcome {
  kind: 'success' | 'warning'
  message: string
  txUrl?: string
}

const TEST_MINT_AMOUNT = '100'

export const formatAmount = (value: bigint | null | undefined, decimals: number, maxFraction = 4): string => {
  if (value === null || value === undefined) return '—'
  const [whole, fraction = ''] = formatUnits(value, decimals).split('.')
  const trimmed = fraction.slice(0, maxFraction).replace(/0+$/, '')
  return trimmed ? `${whole}.${trimmed}` : whole
}

const errorMessage = (error: unknown, settings: BubbleSettings): string => {
  const message = error instanceof Error ? error.message : String(error)
  if (/user rejected|denied|rejected the request|did not approve/i.test(message)) return 'You rejected the request in your wallet.'
  if (/insufficient funds/i.test(message)) return `Not enough ${settings.nativeSymbol} on ${settings.chainName} to pay for gas.`
  // viem errors carry a long multi-line explanation; the first line is the useful part.
  return message.split('\n')[0] ?? message
}

/**
 * State of the widget for one or more Bubble networks. The selected network follows the wallet's chain when the wallet
 * is on one of them; otherwise it is the first, or the one the user picked.
 */
export function usePrivateTransfers(networks: BubbleSettings[]) {
  const { address, chainId, isConnected, provider, connect, switchChain } = useWallet()
  const [pickedChainId, setPickedChainId] = useState<number | null>(null)
  const walletNetwork = networks.find((network) => network.chainId === chainId)
  const settings: BubbleSettings =
    walletNetwork ?? networks.find((network) => network.chainId === pickedChainId) ?? networks[0]
  const [tokenIndexByChain, setTokenIndexByChain] = useState<Record<number, number>>({})
  const tokenIndex = Math.min(tokenIndexByChain[settings.chainId] ?? 0, settings.tokens.length - 1)
  const token: ConfidentialTokenPair = settings.tokens[tokenIndex]
  const onRightChain = chainId === settings.chainId

  const client = useMemo(() => {
    if (!provider || !address) return null
    return new SodaClient({
      provider: provider as unknown as EIP1193Provider,
      account: address as `0x${string}`,
      settings,
      proxy: createBubbleProxyClient(settings.proxyUrl),
      keyStore: createLocalUserKeyStore(settings.keyEnvironment),
    })
  }, [provider, address, settings])

  const [onboarded, setOnboarded] = useState(false)
  const [balances, setBalances] = useState<TokenBalances | null>(null)
  const [balancesError, setBalancesError] = useState<string | null>(null)
  const [loadingBalances, setLoadingBalances] = useState(false)
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ActionOutcome | null>(null)
  const [error, setError] = useState<string | null>(null)
  const refreshId = useRef(0)

  const refresh = useCallback(async () => {
    if (!client) return
    const id = ++refreshId.current
    setLoadingBalances(true)
    setBalancesError(null)
    try {
      const next = await client.readBalances(token)
      if (id === refreshId.current) setBalances(next)
    } catch (reason) {
      if (id === refreshId.current) setBalancesError(errorMessage(reason, settings))
    } finally {
      if (id === refreshId.current) setLoadingBalances(false)
    }
  }, [client, token, settings])

  useEffect(() => {
    setOnboarded(client?.isOnboarded() ?? false)
    setBalances(null)
    setOutcome(null)
    setError(null)
    void refresh()
  }, [client, refresh])

  const run = useCallback(
    async (task: (client: SodaClient) => Promise<ActionOutcome>) => {
      if (!client || busy) return
      setBusy(true)
      setError(null)
      setOutcome(null)
      try {
        setOutcome(await task(client))
        void refresh()
      } catch (reason) {
        setError(errorMessage(reason, settings))
      } finally {
        setStep(null)
        setBusy(false)
      }
    },
    [client, busy, refresh, settings],
  )

  const onboard = useCallback(
    () =>
      run(async (soda) => {
        await soda.onboard(setStep)
        setOnboarded(true)
        return { kind: 'success', message: 'Your private balance is ready.' }
      }),
    [run],
  )

  const canMint = settings.testnet && Boolean(token.mintable)

  const mint = useCallback(
    () =>
      run(async (soda) => {
        if (!canMint) throw new Error(`${token.underlyingSymbol} is a real token and cannot be minted.`)
        const hash = await soda.mintTestTokens(token, parseUnits(TEST_MINT_AMOUNT, token.underlyingDecimals), setStep)
        return {
          kind: 'success',
          message: `Minted ${TEST_MINT_AMOUNT} ${token.underlyingSymbol}.`,
          txUrl: soda.explorerTxUrl(hash),
        }
      }),
    [run, token, canMint],
  )

  const submit = useCallback(
    (action: PrivateAction, amountText: string, recipient: string) =>
      run(async (soda) => {
        const trimmed = amountText.trim()
        if (!/^\d*\.?\d+$/.test(trimmed)) throw new Error('Enter an amount, for example 10 or 2.5.')
        if (action === 'shield') {
          const amount = parseUnits(trimmed, token.underlyingDecimals)
          const hash = await soda.shield(token, amount, setStep)
          return {
            kind: 'success',
            message: `Shielded ${trimmed} ${token.underlyingSymbol} into your private balance.`,
            txUrl: soda.explorerTxUrl(hash),
          }
        }
        const amount = parseUnits(trimmed, token.confidentialDecimals)
        if (action === 'send') {
          const { hash, sentAmount } = await soda.sendPrivately(token, recipient.trim(), amount, setStep)
          return {
            kind: 'success',
            message: `Sent ${formatAmount(sentAmount, token.confidentialDecimals)} ${token.confidentialSymbol} privately. The amount is hidden on chain.`,
            txUrl: soda.explorerTxUrl(hash),
          }
        }
        const result = await soda.unshield(token, amount, setStep)
        const txUrl = soda.explorerTxUrl(result.hash)
        switch (result.status) {
          case 'success':
            return {
              kind: 'success',
              message: `Unshielded ${formatAmount(result.paidAmount, token.underlyingDecimals)} ${token.underlyingSymbol} to your public balance.`,
              txUrl,
            }
          case 'failed':
            return { kind: 'warning', message: 'Nothing was unshielded: your private balance does not cover this amount.', txUrl }
          case 'parked':
            return { kind: 'warning', message: 'The unshield is settled but waiting to be claimed.', txUrl }
          default:
            return {
              kind: 'warning',
              message: 'The unshield request is confirmed, but Bubble has not settled it yet. Refresh in a few minutes.',
              txUrl,
            }
        }
      }),
    [run, token],
  )

  const selectNetwork = useCallback(
    (nextChainId: number) => {
      if (busy || !networks.some((network) => network.chainId === nextChainId)) return
      setPickedChainId(nextChainId)
      setOutcome(null)
      setError(null)
      // A connected wallet on another chain moves with the pick, so the widget and the wallet agree.
      if (isConnected && chainId !== nextChainId) {
        const next = networks.find((network) => network.chainId === nextChainId) as BubbleSettings
        switchChain(nextChainId).catch((reason: unknown) => setError(errorMessage(reason, next)))
      }
    },
    [busy, networks, isConnected, chainId, switchChain],
  )

  const selectToken = useCallback(
    (index: number) => {
      if (busy || index < 0 || index >= settings.tokens.length) return
      setTokenIndexByChain((current) => ({ ...current, [settings.chainId]: index }))
      setOutcome(null)
      setError(null)
    },
    [busy, settings],
  )

  return {
    networks,
    settings,
    selectNetwork,
    token,
    tokenIndex,
    selectToken,
    canMint,
    address,
    isConnected,
    onRightChain,
    connect,
    switchToChain: () => switchChain(settings.chainId),
    onboarded,
    balances,
    balancesError,
    loadingBalances,
    refresh,
    busy,
    step,
    outcome,
    error,
    onboard,
    mint,
    submit,
    dismiss: () => {
      setOutcome(null)
      setError(null)
    },
  }
}

export type PrivateTransfersState = ReturnType<typeof usePrivateTransfers>
