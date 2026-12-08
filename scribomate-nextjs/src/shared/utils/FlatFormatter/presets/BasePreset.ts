// src/shared/utils/FlatFormatter/presets/BasePreset.ts
import { FlatFormatter, FormatConfigurator } from '@loonylabs/llm-middleware';
import { logger } from '@/lib/logging';

// Base interface for all entities
export interface BaseEntity {
  [key: string]: any;
}

// Preprocessed Entity Interface
export interface ProcessedEntity {
  [key: string]: string | number | boolean;
}

// Format Config Type (based on what FormatConfigurator.build() returns)
export type FormatConfig = {
  format: 'sections' | 'numbered' | 'table' | 'separator';
  itemPrefix?: string;
  itemSuffix?: string;
  indentLevel?: number;
  includeArrayIndices?: boolean;
  separator?: string;
  keyValueSeparator?: string;
  ignoreEmptyValues?: boolean;
  ignoredKeys?: string[];
  customFormatters?: Record<string, (value: any) => string>;
  entryTitleKey?: string;
  entryTitleAsPrefix?: boolean;
  entryTitleDefault?: string;
};

// Abstract base class for all presets
export abstract class BasePreset<TOriginal extends BaseEntity, TProcessed extends ProcessedEntity = ProcessedEntity> {
  protected defaultFormat: FormatConfig;
  protected entityTypeName: string;

  constructor(entityTypeName: string, defaultFormat?: FormatConfig) {
    this.entityTypeName = entityTypeName;
    this.defaultFormat = defaultFormat || this.createDefaultFormat();
  }

  // MUST be overridden by every implementation
  protected abstract preprocessEntity(entity: TOriginal): TProcessed;

  // Create the default format (can be overridden)
  protected createDefaultFormat(): FormatConfig {
    return new FormatConfigurator()
      .withFormat('numbered')
      .withItemPrefix(`[${this.entityTypeName}`)
      .withItemSuffix(']')
      .withEntryTitleKey('Name')
      .ignoreEmptyValues(true)
      .withKeyValueSeparator(': ')
      .build();
  }

  // === CENTRAL NULL-SAFETY - TRANSPARENT TO CONCRETE PRESETS ===

  /**
   * Safe wrapper around the concrete preprocessEntity implementation.
   * Catches all errors and handles null/undefined entities.
   */
  private safePreprocessEntityWrapper(entity: TOriginal | null | undefined): TProcessed | null {
    // Null/undefined check
    if (entity == null) {
      return null;
    }

    // Type check
    if (typeof entity !== 'object') {
      logger.warn('Entity is not an object', { context: this.constructor.name, metadata: { type: typeof entity } });
      return null;
    }

    try {
      // Call the concrete implementation
      return this.preprocessEntity(entity);
    } catch (error) {
      // Catch all errors (e.g. "Cannot read properties of undefined")
      logger.warn('Error in preprocessEntity', { context: this.constructor.name, error: String(error), metadata: { entity } });

      // Try to build a minimal fallback entity
      try {
        return this.createFallbackEntity(entity);
      } catch (fallbackError) {
        logger.warn('Fallback creation also failed', { context: this.constructor.name, error: String(fallbackError) });
        return null;
      }
    }
  }

  /**
   * Builds a minimal fallback entity on errors.
   * Uses generic lookups without relying on specific property names.
   */
  private createFallbackEntity(entity: any): TProcessed {
    const fallback: any = {};

    // Try to find common name patterns
    const possibleNameFields = ['Name', 'name', 'title', 'Title', 'Titel'];
    const possibleDescFields = ['Beschreibung', 'description', 'desc', 'Description'];

    // Safe lookup for a name
    let foundName = `Unbekannter ${this.entityTypeName}`;
    for (const field of possibleNameFields) {
      if (entity && typeof entity === 'object' && entity[field] != null) {
        foundName = String(entity[field]);
        break;
      }
      // Also try nested access
      const nested = this.safeNestedAccess(entity, field);
      if (nested != null) {
        foundName = String(nested);
        break;
      }
    }

    // Safe lookup for a description
    let foundDesc = 'Keine Details verfügbar';
    for (const field of possibleDescFields) {
      if (entity && typeof entity === 'object' && entity[field] != null) {
        foundDesc = String(entity[field]);
        break;
      }
      const nested = this.safeNestedAccess(entity, field);
      if (nested != null) {
        foundDesc = String(nested);
        break;
      }
    }

    // Build the minimal fallback entity
    fallback['Name'] = foundName;
    fallback['Status'] = 'Daten teilweise beschädigt';
    fallback['Verfügbare Info'] = foundDesc;

    return fallback as TProcessed;
  }

  /**
   * Safe navigation through nested objects
   */
  private safeNestedAccess(obj: any, path: string): any {
    if (!obj || typeof obj !== 'object') return null;
    
    try {
      const keys = path.split('.');
      let current = obj;
      
      for (const key of keys) {
        if (current == null || typeof current !== 'object') {
          return null;
        }
        current = current[key];
      }
      
      return current;
    } catch {
      return null;
    }
  }

  // === PREPROCESSING FUNCTIONS ===

  /**
   * Preprocessing for arrays and single entities with transparent null-safety.
   * Existing presets are unaffected by it.
   */
  protected preprocessEntities(entities: TOriginal | TOriginal[] | null | undefined): TProcessed[] {
    if (!entities) {
      return [];
    }

    const entitiesArray = Array.isArray(entities) ? entities : [entities];
    
    return entitiesArray
      .map(entity => this.safePreprocessEntityWrapper(entity))
      .filter((processed): processed is TProcessed => processed !== null);
  }

  // Format adjustment for single objects
  protected createSingleObjectFormat(baseFormat: FormatConfig): FormatConfig {
    // Automatic adjustment for single objects
    switch (baseFormat.format) {
      case 'numbered':
        // For numbered: convert to sections (no automatic [1] numbering)
        return {
          ...baseFormat,
          format: 'sections'
        };
        
      case 'separator':
      case 'table':
      case 'sections':
        // For all others: keep the format
        return baseFormat;
        
default:
        return baseFormat;
    }
  }

  // Optional overridable special format for single objects
  protected getSingleObjectFormat(): FormatConfig | null {
    // Subclasses can override this for special single-object formats
    // Returning null means: use createSingleObjectFormat()
    return null;
  }

  // === MAIN FORMATTING FUNCTION ===

  /**
   * Robust formatForLLM with central null-safety.
   * Existing presets keep working without changes.
   */
  public formatForLLM(
    entities?: TOriginal | TOriginal[] | null, 
    header?: string, 
    format?: FormatConfig
  ): string {
    // Null/undefined check
    if (!entities) {
      const fallbackMessage = `Keine ${this.entityTypeName.toLowerCase()}s verfügbar`;
      return header ? `${header}\n${fallbackMessage}` : fallbackMessage;
    }

    const formatToUse = format || this.defaultFormat;

    try {
      // Distinguish between array and single object
      if (Array.isArray(entities)) {
        // Array processing (regular numbered list output)
        const processed = this.preprocessEntities(entities);
        
        if (processed.length === 0) {
          const fallbackMessage = `Keine gültigen ${this.entityTypeName.toLowerCase()}s verfügbar`;
          return header ? `${header}\n${fallbackMessage}` : fallbackMessage;
        }
        
        const formatted = FlatFormatter.flatten(processed, formatToUse);
        return header ? `${header}\n${formatted}` : formatted;
        
      } else {
        // Single-object processing (WITHOUT automatic array conversion)
        const processed = this.safePreprocessEntityWrapper(entities);
        
        if (!processed) {
          const fallbackMessage = `${this.entityTypeName} nicht verfügbar oder beschädigt`;
          return header ? `${header}\n${fallbackMessage}` : fallbackMessage;
        }
        
        // Check for a special single-object configuration from the subclass
        const singleFormat = this.getSingleObjectFormat() || this.createSingleObjectFormat(formatToUse);
        const formatted = FlatFormatter.flatten(processed, singleFormat);
        
        return header ? `${header}\n${formatted}` : formatted;
      }
    } catch (error) {
      logger.error('Error in formatForLLM', { context: this.constructor.name, error: String(error), metadata: { entities } });

      const errorMessage = `Fehler beim Formatieren von ${this.entityTypeName.toLowerCase()}s`;
      return header ? `${header}\n${errorMessage}` : errorMessage;
    }
  }

  // Getter for the default format (for advanced customisation)
  public getDefaultFormat(): FormatConfig {
    return this.defaultFormat;
  }

  // Format builder for special cases
  public createFormat(): FormatConfigurator {
    return new FormatConfigurator();
  }

  // Helper for explicit single-object formatting
  public formatSingleEntity(
    entity: TOriginal | null | undefined,
    header?: string,
    format?: FormatConfig
  ): string {
    // Explicit method for single objects (if needed)
    return this.formatForLLM(entity, header, format);
  }

  // Helper for explicit array formatting
  public formatMultipleEntities(
    entities: TOriginal[] | null | undefined,
    header?: string,
    format?: FormatConfig
  ): string {
    // Explicit method for arrays (if needed)
    return this.formatForLLM(entities, header, format);
  }

  // === DEBUG FUNCTIONS ===

  /**
   * Debug helper for entity structure
   */
  protected debugEntity(entity: any, entityName: string = 'Entity'): void {
    logger.debug('Entity structure', {
      context: this.constructor.name,
      metadata: {
        entityName,
        isNull: entity === null,
        isUndefined: entity === undefined,
        type: typeof entity,
        keys: entity && typeof entity === 'object' ? Object.keys(entity) : 'N/A',
        sample: entity && typeof entity === 'object' ?
          Object.fromEntries(Object.entries(entity).slice(0, 3)) : entity
      }
    });
  }
}
