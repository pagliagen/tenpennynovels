import mongoose, { Schema, model, Document } from 'mongoose';
import { softDeletePlugin, SoftDeleteMethods } from '@database/plugins/softDeletePlugin';

export enum ItemCategory {
  CLOTHING = 'clothing',
  ACCESSORIES = 'accessories',
  TOOLS = 'tools',
  WEAPONS = 'weapons',
  BOOKS = 'books',
  DOCUMENTS = 'documents',
  MEDICAL = 'medical',
  FOOD_DRINK = 'food_drink',
  HOUSEHOLD = 'household',
  LUXURY = 'luxury',
  PROFESSIONAL = 'professional',
  TRANSPORT = 'transport',
  CURIOSITIES = 'curiosities',
  OCCULT = 'occult',
  CONSUMABLES = 'consumables',
  SERVICES = 'services'
}

/**
 * Reparti dello scaffale del Mercato (apps/game). Esplicito e separato da
 * `category`: la categoria governa equip e uso (ItemController, WeaponService),
 * il reparto è solo la vista dello scaffale. Il reparto «servizi» non ha item:
 * usa la collection Service, ma resta nell'enum perché lo scaffale lo conosce.
 */
export const MARKET_SECTIONS = [
  'servizi',
  'farmacia',
  'camuffamento',
  'armi',
  'trasporti',
  'mestiere'
] as const;

export type MarketSection = (typeof MARKET_SECTIONS)[number];

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, string> = {
  [ItemCategory.CLOTHING]: 'Abbigliamento',
  [ItemCategory.ACCESSORIES]: 'Accessori',
  [ItemCategory.TOOLS]: 'Strumenti',
  [ItemCategory.WEAPONS]: 'Armi',
  [ItemCategory.BOOKS]: 'Libri',
  [ItemCategory.DOCUMENTS]: 'Documenti',
  [ItemCategory.MEDICAL]: 'Medico',
  [ItemCategory.FOOD_DRINK]: 'Cibo e Bevande',
  [ItemCategory.HOUSEHOLD]: 'Casalinghi',
  [ItemCategory.LUXURY]: 'Lusso',
  [ItemCategory.PROFESSIONAL]: 'Professionale',
  [ItemCategory.TRANSPORT]: 'Trasporti',
  [ItemCategory.CURIOSITIES]: 'Curiosità',
  [ItemCategory.OCCULT]: 'Occulto',
  [ItemCategory.CONSUMABLES]: 'Consumabili',
  [ItemCategory.SERVICES]: 'Servizi'
};

export interface IItem extends Document, SoftDeleteMethods {
  // Basic info
  name: string;
  description: string;
  descriptionHtml?: string;
  category: ItemCategory;
  subcategory?: string;
  marketSection?: MarketSection;          // Reparto dello scaffale del Mercato
  tradeOccupations?: Schema.Types.ObjectId[]; // Occupazioni a cui l'attrezzo è associato (solo evidenza, non restrizione)

  // Visual representation
  imageUrl?: string;              // URL CDN (upload manuale via pannello gestione)
  image?: string;                 // Filename statico in apps/game/public/items/ (es. "stetoscopio.png"),
                                   // generato da local-tools/imagegen — stesso pattern di Occupation.image

  // Availability and distribution
  isPublic: boolean;              // Available in General Stores
  availableLocations: Schema.Types.ObjectId[];   // Location IDs where item can be purchased
  isAdminOnly: boolean;          // Only grantable through management panel

  // Pricing
  basePrice: number; // in pence

  // Prerequisites (same as occupations and corporations)
  prerequisites?: {
    minimumStats?: { [statName: string]: number };
    minimumSkills?: { [skillName: string]: number };
    requiredOccupations?: string[];      // Occupation IDs
    requiredCorporations?: {
      corporationId: Schema.Types.ObjectId;
      minimumRole?: string;
    }[];
    requiredGender?: 'male' | 'female';
    minimumAge?: number;
    maximumAge?: number;
    requiredSocialClass?: string[];    // Legacy support
    requiredFinancialClasses?: string[];     // New system: ["Indigente", "Povero", "Modesto", etc.]

    // Item prerequisites
    requiredItems?: Schema.Types.ObjectId[];            // Must own these items first
    excludeIfHasItems?: Schema.Types.ObjectId[];        // Cannot own these items

    // Special conditions
    customConditions?: string[];         // Special requirements description
  };

  // Item properties
  properties: {
    isStackable: boolean;               // Can own multiple copies
    maxQuantity?: number;               // Maximum quantity per character
    durability?: number;                // Item condition (1-100)
    isConsumable: boolean;              // Item is consumed on use
    consumptionType?: 'direct' | 'indirect';  // How the item is consumed
    consumesItems?: {                  // For indirect consumption (e.g., gun consumes ammo)
      itemId: Schema.Types.ObjectId;                  // What item is consumed
      quantityConsumed: number;        // How many are consumed per use
      required: boolean;               // Must have this item to use
    }[];
  };

  // Financial system integration
  financialSettings: {
    eligibleForCredit: boolean;        // Can be purchased using credit line
    socialClassesEligible?: string[];  // Which social classes can buy with credit
  };

  // Shop and trading
  shopSettings: {
    canBePurchased: boolean;
    canBeSold: boolean;                // Can character sell back to shop
    sellBackPrice?: number; // Price when selling to shop (usually lower)
    canBeTradedBetweenPlayers: boolean;

    // Stock management
    hasLimitedStock: boolean;
    defaultStock?: number;             // Default stock for new shops
    restockInterval?: string;          // How often stock replenishes
    restockQuantity?: number;          // How much stock is added
  };

  // Weapon stats (for combat system)
  weaponStats?: {
    weaponType: 'unarmed' | 'melee_blunt' | 'melee_blade' | 'ranged_firearm' | 'ranged_thrown';
    skill: string;                     // Required skill name (e.g., "Armi da botta")
    damageFormula: string;             // e.g., "1d6+2", "1d8+db"
    range: 'melee' | 'ranged';
    requiresExtraction: boolean;       // Weapon must be drawn first
    applyBonusDamage: boolean;         // Apply damage bonus from STR/SIZ
    halfBonusDamage: boolean;          // Only half of the bonus damage applies (e.g. bows)
    ammoCapacity?: number;             // "Colpi" — rounds before reload, absent for melee weapons
    rangeMeters?: number;              // "Gittata base" — absent for melee weapons
    blastRadiusMeters?: number;        // "Area" — explosives only
  };

  // Metadata
  createdBy: Schema.Types.ObjectId;                   // Staff member who created item
  createdAt: Date;
  updatedAt: Date;
}

export interface ICharacterInventory extends Document {
  characterId: Schema.Types.ObjectId;

  // Inventory items
  items: {
    id: Schema.Types.ObjectId;
    itemId: Schema.Types.ObjectId;
    quantity: number;
    condition?: number;        // Durability (1-100)
    customName?: string;       // Player-given name
    customDescription?: string; // Player-added description

    // Acquisition details
    acquiredAt: Date;
    acquiredThrough: 'purchase' | 'trade' | 'admin_grant' | 'quest_reward' | 'found' | 'crafted';
    purchasePrice?: number;
    acquiredFrom?: string;     // Character ID or shop ID

    // Current status
    isEquipped: boolean;       // For clothing/accessories/tools
    isVisible: boolean;        // Other players can see this item

    // Usage tracking
    timesUsed?: number;
    lastUsed?: Date;
  }[];

  // Inventory limits
  maxCarryingCapacity?: number;
  currentWeight?: number;

  // Metadata
  lastUpdated: Date;
}

export interface IShop extends Document {
  name: string;
  description: string;

  // Shop location and type
  type: 'location_shop' | 'general_store';
  locationId?: Schema.Types.ObjectId;       // null for general stores

  // Shop owner and management
  ownerId?: Schema.Types.ObjectId;          // Character ID if player-owned
  ownerType?: 'character' | 'corporation' | 'npc' | 'system';
  isNPCOwned: boolean;
  shopkeeperName: string;

  // Shop settings
  settings: {
    isOpen: boolean;
    openingHours?: string;    // e.g., "9:00-17:00"
    acceptsCash: boolean;
    acceptsBankTransfer: boolean;

    // Trading policies
    buybackPercentage: number; // Percentage of original price for buybacks
    hagglingAllowed: boolean;

    // Access control
    isPublic: boolean;
    allowedCustomers?: Schema.Types.ObjectId[]; // Character IDs or corporation IDs
    bannedCustomers?: Schema.Types.ObjectId[];  // Character IDs
  };

  // Reputation and quality
  reputation: number;        // 1-100 scale
  qualityRating: number;     // 1-100 scale

  // Metadata
  createdAt: Date;
  updatedAt: Date;
}

export interface IShopItem extends Document {
  itemId: Schema.Types.ObjectId;
  shopId: Schema.Types.ObjectId;

  // Pricing and availability
  price: number; // in pence
  isInStock: boolean;
  currentStock: number;          // Made required for stock management
  maxStock: number;              // Made required for stock management

  // Stock management (for corporation shops)
  autoRestock: boolean;          // Does this item restock automatically?
  restockCost?: number;     // Cost per unit to restock (paid from corp treasury)
  restockThreshold?: number;     // Restock when stock falls below this number
  restockAmount?: number;        // How many units to order when restocking

  // Special shop conditions
  localPrerequisites?: {     // Additional requirements for this shop
    minimumReputation?: number;
    requiredRelationship?: string;
  };

  // Pricing history
  priceHistory?: {
    price: number;
    changedAt: Date;
    reason?: string;
  }[];

  // Metadata
  addedAt: Date;
  lastSold?: Date;
  totalSold: number;
}

const ItemSchema = new Schema<IItem>({
  // Basic info
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 2000
  },
  // Stesso testo con stili, già sanificato (`core/location/utils/locationRichText.ts`); assente = vale `description`.
  descriptionHtml: {
    type: String,
    trim: true,
    maxlength: 10000
  },
  category: {
    type: String,
    required: true,
    enum: Object.values(ItemCategory)
  },
  subcategory: {
    type: String,
    trim: true
  },
  marketSection: {
    type: String,
    enum: MARKET_SECTIONS
  },
  tradeOccupations: [{
    type: Schema.Types.ObjectId,
    ref: 'Occupation'
  }],

  // Visual representation
  imageUrl: {
    type: String,
    trim: true,
    maxlength: 500
  },
  image: {
    type: String,
    trim: true,
    maxlength: 255
  },

  // Availability
  isPublic: {
    type: Boolean,
    default: false
  },
  availableLocations: [{
    type: Schema.Types.ObjectId,
    ref: 'Location'
  }],
  isAdminOnly: {
    type: Boolean,
    default: false
  },

  // Pricing
  basePrice: {
    type: Number,
    required: true,
    min: 0
  },

  // Prerequisites
  prerequisites: {
    minimumStats: { type: Map, of: Number },
    minimumSkills: { type: Map, of: Number },
    requiredOccupations: [String],
    requiredCorporations: [{
      corporationId: {
        type: Schema.Types.ObjectId,
        ref: 'Corporation',
        required: true
      },
      minimumRole: String
    }],
    requiredGender: { type: String, enum: ['male', 'female'] },
    minimumAge: Number,
    maximumAge: Number,
    requiredSocialClass: [{ type: String, enum: ['working', 'middle', 'upper'] }],    // Legacy support
    requiredFinancialClasses: [String],   // New system: social class names
    requiredItems: [{
      type: Schema.Types.ObjectId,
      ref: 'Item'
    }],
    excludeIfHasItems: [{
      type: Schema.Types.ObjectId,
      ref: 'Item'
    }],
    customConditions: [String]
  },

  // Properties
  properties: {
    isStackable: { type: Boolean, default: false },
    maxQuantity: { type: Number, min: 1 },
    durability: { type: Number, min: 1, max: 100 },
    isConsumable: { type: Boolean, default: false },
    consumptionType: { type: String, enum: ['direct', 'indirect'] },
    consumesItems: [{
      itemId: {
        type: Schema.Types.ObjectId,
        ref: 'Item',
        required: true
      },
      quantityConsumed: { type: Number, required: true, min: 1 },
      required: { type: Boolean, default: true }
    }],
  },

  // Financial system integration
  financialSettings: {
    eligibleForCredit: { type: Boolean, default: true },
    socialClassesEligible: [String]  // Which social classes can purchase with credit
  },

  // Shop settings
  shopSettings: {
    canBePurchased: { type: Boolean, default: true },
    canBeSold: { type: Boolean, default: true },
    sellBackPrice: { type: Number, min: 0 },
    canBeTradedBetweenPlayers: { type: Boolean, default: true },
    hasLimitedStock: { type: Boolean, default: false },
    defaultStock: { type: Number, min: 0 },
    restockInterval: String,
    restockQuantity: { type: Number, min: 0 }
  },

  // Weapon stats (for combat system)
  weaponStats: {
    weaponType: {
      type: String,
      enum: ['unarmed', 'melee_blunt', 'melee_blade', 'ranged_firearm', 'ranged_thrown']
    },
    skill: String,
    damageFormula: String,
    range: {
      type: String,
      enum: ['melee', 'ranged']
    },
    requiresExtraction: Boolean,
    applyBonusDamage: Boolean,
    halfBonusDamage: Boolean,
    ammoCapacity: { type: Number, min: 0 },
    rangeMeters: { type: Number, min: 0 },
    blastRadiusMeters: { type: Number, min: 0 }
  },

  // Management
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: 'User',
    required: true
  }
}, {
  timestamps: true,
  collection: 'items'
});

const CharacterInventorySchema = new Schema<ICharacterInventory>({
  characterId: {
    type: Schema.Types.ObjectId,
    ref: 'Character',
    required: true,
    unique: true
  },

  items: [{
    id: { type: Schema.Types.ObjectId, auto: true },
    itemId: {
      type: Schema.Types.ObjectId,
      ref: 'Item',
      required: true
    },
    quantity: { type: Number, required: true, min: 1 },
    condition: { type: Number, min: 1, max: 100 },
    customName: { type: String, trim: true },
    customDescription: { type: String, trim: true },

    acquiredAt: { type: Date, required: true },
    acquiredThrough: {
      type: String,
      enum: ['purchase', 'trade', 'admin_grant', 'quest_reward', 'found', 'crafted'],
      required: true
    },
    purchasePrice: { type: Number, min: 0 },
    acquiredFrom: String,

    isEquipped: { type: Boolean, default: false },
    isVisible: { type: Boolean, default: true },

    timesUsed: { type: Number, default: 0 },
    lastUsed: Date
  }],

  maxCarryingCapacity: { type: Number, min: 0 },
  currentWeight: { type: Number, default: 0 },

  lastUpdated: { type: Date, default: Date.now }
}, {
  collection: 'character_inventories'
});

const ShopSchema = new Schema<IShop>({
  name: {
    type: String,
    required: true,
    trim: true,
    maxlength: 100
  },
  description: {
    type: String,
    required: true,
    trim: true,
    maxlength: 1000
  },

  type: {
    type: String,
    enum: ['location_shop', 'general_store'],
    required: true
  },
  locationId: {
    type: Schema.Types.ObjectId,
    ref: 'Location'
  },

  ownerId: Schema.Types.ObjectId,
  ownerType: {
    type: String,
    enum: ['character', 'corporation', 'npc', 'system']
  },
  isNPCOwned: {
    type: Boolean,
    default: false
  },
  shopkeeperName: {
    type: String,
    required: true,
    trim: true
  },

  settings: {
    isOpen: { type: Boolean, default: true },
    openingHours: String,
    acceptsCash: { type: Boolean, default: true },
    acceptsBankTransfer: { type: Boolean, default: true },
    buybackPercentage: { type: Number, default: 50, min: 0, max: 100 },
    hagglingAllowed: { type: Boolean, default: false },
    isPublic: { type: Boolean, default: true },
    allowedCustomers: [{
      type: Schema.Types.ObjectId,
      refPath: 'ownerType'
    }],
    bannedCustomers: [{
      type: Schema.Types.ObjectId,
      ref: 'Character'
    }]
  },

  reputation: { type: Number, default: 50, min: 1, max: 100 },
  qualityRating: { type: Number, default: 50, min: 1, max: 100 }
}, {
  timestamps: true,
  collection: 'shops'
});

const ShopItemSchema = new Schema<IShopItem>({
  itemId: {
    type: Schema.Types.ObjectId,
    ref: 'Item',
    required: true
  },
  shopId: {
    type: Schema.Types.ObjectId,
    ref: 'Shop',
    required: true
  },

  price: { type: Number, required: true, min: 0 },
  isInStock: { type: Boolean, default: true },
  currentStock: { type: Number, required: true, min: 0 },
  maxStock: { type: Number, required: true, min: 0 },

  autoRestock: { type: Boolean, default: false },
  restockCost: { type: Number, min: 0 },
  restockThreshold: { type: Number, min: 0 },
  restockAmount: { type: Number, min: 0 },

  localPrerequisites: {
    minimumReputation: { type: Number, min: 1, max: 100 },
    requiredRelationship: String
  },

  priceHistory: [{
    price: { type: Number, required: true },
    changedAt: { type: Date, required: true },
    reason: String
  }],

  addedAt: { type: Date, default: Date.now },
  lastSold: Date,
  totalSold: { type: Number, default: 0 }
}, {
  collection: 'shop_items'
});

// Indexes
// name already has unique constraint
ItemSchema.index({ category: 1 });
ItemSchema.index({ isPublic: 1 });
ItemSchema.index({ availableLocations: 1 });
ItemSchema.index({ 'properties.isConsumable': 1 });

// characterId already has unique constraint
CharacterInventorySchema.index({ 'items.itemId': 1 });

ShopSchema.index({ type: 1, locationId: 1 });
ShopSchema.index({ ownerId: 1, ownerType: 1 });
ShopSchema.index({ 'settings.isPublic': 1, 'settings.isOpen': 1 });

ShopItemSchema.index({ shopId: 1, itemId: 1 }, { unique: true });
ShopItemSchema.index({ itemId: 1 });
ShopItemSchema.index({ isInStock: 1, currentStock: 1 });

ItemSchema.virtual('categoryLabel').get(function() {
  return ITEM_CATEGORY_LABELS[this.category as ItemCategory] || this.category;
});

ItemSchema.set('toJSON', { virtuals: true });

CharacterInventorySchema.methods.addItem = function(itemId: Schema.Types.ObjectId, quantity: number, acquiredThrough: string, additionalData = {}) {
  // Check if item already exists and is stackable
  const existingItem = this.items.find((item: any) => item.itemId.equals(itemId));

  if (existingItem) {
    existingItem.quantity += quantity;
    existingItem.lastUsed = undefined; // Reset usage tracking
  } else {
    this.items.push({
      itemId,
      quantity,
      acquiredAt: new Date(),
      acquiredThrough,
      ...additionalData
    });
  }

  this.lastUpdated = new Date();
};

CharacterInventorySchema.methods.removeItem = function(inventoryItemId: Schema.Types.ObjectId, quantity: number = 1) {
  const item = this.items.id(inventoryItemId);
  if (!item) return false;

  if (item.quantity <= quantity) {
    this.items.pull(inventoryItemId);
  } else {
    item.quantity -= quantity;
  }

  this.lastUpdated = new Date();
  return true;
};

CharacterInventorySchema.methods.hasItem = function(itemId: Schema.Types.ObjectId, minQuantity = 1) {
  const item = this.items.find((item: any) => item.itemId.equals(itemId));
  return item && item.quantity >= minQuantity;
};

ShopItemSchema.methods.updateStock = function(quantityChange: number) {
  this.currentStock = Math.max(0, this.currentStock + quantityChange);
  this.isInStock = this.currentStock > 0;

  if (quantityChange < 0) {
    this.lastSold = new Date();
    this.totalSold += Math.abs(quantityChange);
  }
};

ShopItemSchema.methods.needsRestock = function() {
  return this.autoRestock &&
         this.restockThreshold !== undefined &&
         this.currentStock <= this.restockThreshold;
};

// Apply soft delete plugin to Item
ItemSchema.plugin(softDeletePlugin, {
  uniqueKeys: ['name'],
  deletedByField: 'Character'
});

export const Item = mongoose.models.Item || model<IItem>('Item', ItemSchema);
export const CharacterInventory = mongoose.models.CharacterInventory || model<ICharacterInventory>('CharacterInventory', CharacterInventorySchema);
export const Shop = mongoose.models.Shop || model<IShop>('Shop', ShopSchema);
export const ShopItem = mongoose.models.ShopItem || model<IShopItem>('ShopItem', ShopItemSchema);
