import React, { useState } from 'react'
import {
  Alert,
  Anchor,
  Badge,
  BadgeText,
  Button,
  ButtonText,
  Card,
  Heading,
  Input,
  Separator,
  Spinner,
  Text,
  WidgetTabs,
  XStack,
  YStack,
} from '@goodwidget/ui'
import { formatAmount, type PrivateAction, type PrivateTransfersState } from './usePrivateTransfers'

const ACTION_TABS: { id: PrivateAction; label: string }[] = [
  { id: 'shield', label: 'Shield' },
  { id: 'send', label: 'Send privately' },
  { id: 'unshield', label: 'Unshield' },
]

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`

function BalanceRow({ label, value, symbol }: { label: string; value: string; symbol: string }) {
  return (
    <XStack justifyContent="space-between" alignItems="center">
      <Text secondary>{label}</Text>
      <Text>
        {value} {symbol}
      </Text>
    </XStack>
  )
}

/** A row of small buttons where the selected one is filled; hidden when there is only one option. */
function ChoiceRow({
  label,
  options,
  selected,
  disabled,
  onSelect,
}: {
  label: string
  options: { key: string; text: string }[]
  selected: string
  disabled: boolean
  onSelect: (key: string) => void
}) {
  if (options.length < 2) return null
  return (
    <XStack gap="$2" alignItems="center" flexWrap="wrap" aria-label={label}>
      {options.map((option) => (
        <Button
          key={option.key}
          size="sm"
          variant={option.key === selected ? undefined : 'outline'}
          disabled={disabled}
          aria-pressed={option.key === selected}
          onPress={() => onSelect(option.key)}
        >
          <ButtonText>{option.text}</ButtonText>
        </Button>
      ))}
    </XStack>
  )
}

function BalancesCard({ state }: { state: PrivateTransfersState }) {
  const { settings, token, tokenIndex, balances, onboarded, loadingBalances, balancesError, busy, canMint } = state
  return (
    <Card padding="$4" gap="$3">
      <ChoiceRow
        label="Token"
        options={settings.tokens.map((pair, index) => ({ key: String(index), text: pair.underlyingSymbol }))}
        selected={String(tokenIndex)}
        disabled={busy}
        onSelect={(key) => state.selectToken(Number(key))}
      />
      <YStack gap="$1">
        <Text variant="caption">Private balance</Text>
        <Heading level={3}>
          {onboarded ? formatAmount(balances?.privateBalance, token.confidentialDecimals) : 'Hidden'}{' '}
          {token.confidentialSymbol}
        </Heading>
        <Text secondary>Only you can see this amount. On chain it is an encrypted handle.</Text>
      </YStack>
      <Separator />
      <BalanceRow
        label="Public balance"
        value={formatAmount(balances?.publicBalance, token.underlyingDecimals)}
        symbol={token.underlyingSymbol}
      />
      <BalanceRow label="Gas" value={formatAmount(balances?.native, 18, 5)} symbol={settings.nativeSymbol} />
      {balancesError && <Alert type="error" message={balancesError} />}
      <XStack gap="$2" flexWrap="wrap">
        <Button variant="outline" size="sm" disabled={loadingBalances || busy} onPress={() => void state.refresh()}>
          <ButtonText>{loadingBalances ? 'Refreshing…' : 'Refresh'}</ButtonText>
        </Button>
        {canMint && (
          <Button variant="outline" size="sm" disabled={busy} onPress={() => void state.mint()}>
            <ButtonText>Mint 100 test {token.underlyingSymbol}</ButtonText>
          </Button>
        )}
      </XStack>
    </Card>
  )
}

function ActionForm({ state }: { state: PrivateTransfersState }) {
  const { token, busy } = state
  const [action, setAction] = useState<PrivateAction>('shield')
  const [amount, setAmount] = useState('')
  const [recipient, setRecipient] = useState('')

  const help: Record<PrivateAction, string> = {
    shield: `Move public ${token.underlyingSymbol} into your private balance. The shielded amount is visible on chain.`,
    send: `Send ${token.confidentialSymbol} to any address. The amount is encrypted; sender and recipient are visible.`,
    unshield: `Move private ${token.confidentialSymbol} back to public ${token.underlyingSymbol}. Bubble settles it within a few minutes.`,
  }
  const submitLabel: Record<PrivateAction, string> = {
    shield: 'Shield',
    send: 'Send privately',
    unshield: 'Unshield',
  }

  return (
    <Card padding="$3" gap="$3">
      <WidgetTabs
        withConnectionStatus={false}
        tabs={ACTION_TABS}
        activeTab={action}
        onTabChange={(id) => setAction(id as PrivateAction)}
        isTabDisabled={() => busy}
      />
      <YStack gap="$3" paddingHorizontal="$2">
        <Text secondary>{help[action]}</Text>
        {action === 'send' && (
          <Input
            id="private-transfers-recipient"
            label="Recipient address"
            placeholder="0x…"
            value={recipient}
            onChangeText={setRecipient}
            autoCapitalize="none"
          />
        )}
        <Input
          id="private-transfers-amount"
          label={`Amount (${action === 'shield' ? token.underlyingSymbol : token.confidentialSymbol})`}
          placeholder="0.0"
          inputMode="decimal"
          value={amount}
          onChangeText={setAmount}
        />
        <Button fullWidth disabled={busy} onPress={() => void state.submit(action, amount, recipient)}>
          <ButtonText>{submitLabel[action]}</ButtonText>
        </Button>
      </YStack>
    </Card>
  )
}

function StatusArea({ state }: { state: PrivateTransfersState }) {
  const { busy, step, outcome, error, settings } = state
  if (busy) {
    return (
      <Card padding="$3">
        <XStack gap="$3" alignItems="center">
          <Spinner size="sm" />
          <Text>{step ?? 'Working…'}</Text>
        </XStack>
      </Card>
    )
  }
  if (error) return <Alert type="error" title="That did not work" message={error} />
  if (outcome) {
    return (
      <YStack gap="$2">
        <Alert type={outcome.kind === 'success' ? 'success' : 'warning'} message={outcome.message} />
        {outcome.txUrl && (
          <Anchor href={outcome.txUrl}>
            <Text>View transaction on {settings.explorerName}</Text>
          </Anchor>
        )}
      </YStack>
    )
  }
  return null
}

export function PrivateTransfersView({ state }: { state: PrivateTransfersState }) {
  const { networks, settings, address, isConnected, onRightChain, onboarded, busy } = state

  return (
    <YStack gap="$3" width="100%">
      <XStack justifyContent="space-between" alignItems="center" gap="$2">
        <Heading level={5}>Private transfers</Heading>
        <Badge type="info">
          <BadgeText>{settings.chainName}</BadgeText>
        </Badge>
      </XStack>
      <ChoiceRow
        label="Network"
        options={networks.map((network) => ({ key: String(network.chainId), text: network.chainName }))}
        selected={String(settings.chainId)}
        disabled={busy}
        onSelect={(key) => state.selectNetwork(Number(key))}
      />
      {address && <Text variant="caption">Account {shortAddress(address)}</Text>}

      {!isConnected ? (
        <Card padding="$4" gap="$3">
          <Text>Connect a wallet to use private transfers.</Text>
          <Button fullWidth onPress={() => void state.connect()}>
            <ButtonText>Connect wallet</ButtonText>
          </Button>
        </Card>
      ) : !onRightChain ? (
        <Card padding="$4" gap="$3">
          <Text>Your wallet is on another network. These private balances live on {settings.chainName}.</Text>
          <Button fullWidth onPress={() => void state.switchToChain()}>
            <ButtonText>Switch to {settings.chainName}</ButtonText>
          </Button>
        </Card>
      ) : (
        <>
          {!onboarded && (
            <Card padding="$4" gap="$3">
              <Heading level={5}>Set up your private balance</Heading>
              <Text secondary>
                Your wallet signs one message. Bubble, Soda Labs' MPC network, returns an encryption key that only this
                account can rebuild. It is stored in this browser.
              </Text>
              <Button fullWidth disabled={busy} onPress={() => void state.onboard()}>
                <ButtonText>Set up private balance</ButtonText>
              </Button>
            </Card>
          )}
          <BalancesCard state={state} />
          {onboarded && <ActionForm state={state} />}
        </>
      )}

      <StatusArea state={state} />
    </YStack>
  )
}
