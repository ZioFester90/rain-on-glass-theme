// A stand-in until the rain is ported: a see-through picture, so the city shows alone.
import { picture, shader, vec4 } from 'claude-code/shader'

const glass = picture(() => vec4(0, 0, 0, 0))

export default shader({ passes: [glass] })
