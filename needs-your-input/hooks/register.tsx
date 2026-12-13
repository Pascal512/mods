import type { Register } from 'claude-code'

// The section starts at the "🟡 Your turn" or "🟡 À vous" line (plain, bold or heading) and runs to the end of the block.
const MARKER = /^[ \t]*(?:#{1,4}[ \t]*)?(?:\*\*)?[ \t]*🟡[ \t]*(?:Your turn|À vous).*$/m
const CODE_BLOCK = /(^```[\s\S]*?^```[ \t]*$)/m
const YELLOW = '#FFD700'
// Theme accent, close to the colour of inline code in replies.
const CODE = 'permission'

export const register: Register = on => {
  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    const start = MARKER.exec(e.props.text)
    if (!start) return next(e)

    const before = e.props.text.slice(0, start.index).trimEnd()
    const section = e.props.text.slice(start.index)
    const { Box, Text, Markdown } = $.ui.resolve(e)
    const top = before ? await next({ ...e, props: { ...e.props, text: before } }) : null

    // Only **bold** and `code` are kept as inline formatting; everything else is written as is.
    const line = (content: string) => {
      const isTitle = /^\s*#{1,4}\s+/.test(content) || MARKER.test(content)
      const pieces = content.replace(/^\s*#{1,4}\s+/, '').split(/(`[^`]+`|\*\*[^*]+\*\*)/)

      return (
        <Text color={YELLOW} weight={isTitle ? 'bold' : 'regular'}>
          {pieces.map(m => {
            if (/^`[^`]+`$/.test(m)) return <Text color={CODE}>{m.slice(1, -1)}</Text>
            if (/^\*\*[^*]+\*\*$/.test(m)) return <Text weight="bold">{m.slice(2, -2)}</Text>

            return m
          })}
          {content === '' ? ' ' : ''}
        </Text>
      )
    }

    const body = section.split(CODE_BLOCK).flatMap(part => {
      if (part.startsWith('```')) return [<Markdown text={part} />]
      const trimmed = part.replace(/^\n+|\n+$/g, '')

      return trimmed ? trimmed.split('\n').map(line) : []
    })

    return (
      <Box flexDirection="column">
        {top}
        <Box flexDirection="column" marginTop={1} paddingLeft={2}>
          {body}
        </Box>
      </Box>
    )
  })
}
