import { waitForStack } from './helpers'

export default async function globalSetup() {
  await waitForStack()
}
