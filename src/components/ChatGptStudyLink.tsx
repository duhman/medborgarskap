import { countChatGptPluginDirectoryOpen } from '../lib/analyticsClient'

const chatGptPluginUrl = 'https://chatgpt.com/plugins/plugin_asdk_app_6ade10efb1c081918b034537ecffb334'

export function ChatGptStudyLink() {
  return (
    <a
      href={chatGptPluginUrl}
      onClick={countChatGptPluginDirectoryOpen}
      className="mb-link-quiet inline-flex min-h-11 items-center"
      target="_blank"
      rel="noopener noreferrer"
    >
      Öppna Prova medborgarskap i ChatGPT
      <span aria-hidden="true"> ↗</span>
      <span className="sr-only"> (öppnas i ny flik)</span>
    </a>
  )
}
