import { DynamicStructuredTool } from '@langchain/core/tools'
import { evaluate } from 'mathjs'
import { z } from 'zod'

import { readToolPreference, resolveToolNames, toolGate, ToolSelection } from './toolPermissions'

// Die frueheren Web-Werkzeuge (Seitenabruf, Websuche) sind bewusst entfernt: sie waren ein Exfiltrationsweg bei
// Prompt-Injection aus Dokumenten (die Websuche schickte Anfragen an einen fremden Suchdienst).
export type GeneralToolName = 'getCurrentDate' | 'calculateMath'

export interface GeneralToolDefinition {
  name: GeneralToolName
  description: string
  tool: DynamicStructuredTool
}

const getCurrentDateTool = new DynamicStructuredTool({
  name: 'getCurrentDate',
  description:
    'Returns the current date and time. Useful for adding timestamps, dates to documents, or understanding temporal context.',
  schema: z.object({
    format: z
      .enum(['full', 'date', 'time', 'iso'])
      .optional()
      .default('full')
      .describe('Format: "full" (date and time), "date" (date only), "time" (time only), "iso" (ISO 8601)'),
  }),
  func: async ({ format = 'full' }) => {
    const now = new Date()

    switch (format) {
      case 'date':
        return now.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        })
      case 'time':
        return now.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      case 'iso':
        return now.toISOString()
      case 'full':
      default:
        return now.toLocaleString('en-US', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
    }
  },
})

const calculateMathTool = new DynamicStructuredTool({
  name: 'calculateMath',
  description:
    'Evaluates mathematical expressions safely. Useful for calculations, statistics, or numerical data in documents. Supports basic arithmetic (+, -, *, /), parentheses, and common math functions.',
  schema: z.object({
    expression: z.string().describe('The mathematical expression to evaluate (e.g., "2 + 2 * 3")'),
  }),
  func: async ({ expression }) => {
    try {
      const result = evaluate(expression)

      if (typeof result !== 'number' && typeof result !== 'bigint') {
        return `Calculation completed, but result is not a simple number: ${result}`
      }

      return `${expression} = ${result}`
    } catch (error: any) {
      return `Error evaluating expression: ${error.message}`
    }
  },
})

export const generalToolDefinitions: GeneralToolDefinition[] = [
  {
    name: 'getCurrentDate',
    description: getCurrentDateTool.description,
    tool: getCurrentDateTool,
  },
  {
    name: 'calculateMath',
    description: calculateMathTool.description,
    tool: calculateMathTool,
  },
]

export const generalToolNames: GeneralToolName[] = generalToolDefinitions.map(def => def.name)

/** Behaelt nur bekannte Werkzeugnamen (entfernt u. a. gespeicherte Altwerte der frueheren Web-Werkzeuge). */
export function filterGeneralToolNames(names: unknown): GeneralToolName[] {
  return resolveToolNames(names, generalToolNames, [])
}

export function loadEnabledGeneralTools(): GeneralToolName[] {
  return readToolPreference('enabledGeneralTools', generalToolNames, generalToolNames)
}

export function createGeneralTools(enabledTools?: ToolSelection<GeneralToolName>): DynamicStructuredTool[] {
  // Nur das Weglassen nutzt die Standardliste; leere, kaputte oder unbekannte Auswahl gibt nichts frei.
  const gate = toolGate(enabledTools, generalToolNames, generalToolNames)
  return generalToolDefinitions
    .filter(def => gate.offered.includes(def.name))
    .map(
      def =>
        new DynamicStructuredTool({
          name: def.name,
          description: def.description,
          schema: def.tool.schema,
          func: async (input, runManager, config) => {
            gate.assertAllowed(def.name)
            return def.tool.func(input, runManager, config)
          },
        }),
    )
}

export function getGeneralToolDefinitions(): GeneralToolDefinition[] {
  return generalToolDefinitions
}

export function getGeneralTool(name: GeneralToolName): GeneralToolDefinition | undefined {
  return generalToolDefinitions.find(def => def.name === name)
}
