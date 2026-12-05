import { getBase58Decoder, getBase64Encoder, getTransactionDecoder } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

// Signs and sends, in the connected wallet, a transaction the Mecha API built (base64). Returns the signature.
export function useSignAndSend() {
  const wallet = useMobileWallet()
  return async (transaction: string) => {
    const { context } = await wallet.client.rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
    const tx = getTransactionDecoder().decode(getBase64Encoder().encode(transaction))
    return getBase58Decoder().decode(await wallet.signAndSendTransactions(tx, context.slot))
  }
}
