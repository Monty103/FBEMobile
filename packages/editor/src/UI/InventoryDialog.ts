import { Container, Text } from 'pixi.js'
import FD, { InventoryLayoutGroup } from '../core/factorioData'
import F from './controls/functions'
import { Dialog } from './controls/Dialog'
import { Button } from './controls/Button'
import { colors, styles } from './style'
import { isTouchInput } from './layout'

/*
    Cols
    Space   @ 0     +12              ->12
    Items   @ 12    +(10*(36+2))     ->392
    Space   @ 392   +12              ->404
    Width : 12 + (10 * (36 + 2)) + 12 = 404

    Rows
    Space   @ 0   +10                ->10
    Title   @ 10  +24                ->34
    Space   @ 34  +12                ->46
    Groups  @ 46  +68                ->114
    Space   @ 114 +12                ->126
    Items   @ 126 +(8*(36+2))        ->430 (more if a group has more than 8 rows)
    Space   @ 430 +12                ->442
    Height : 10 + 24 + 12 + 68 + 12 + (8*(36+2)) + 12 = 442

    Space   @ 0   +10                ->10
    R.Label @ 10  +16                ->26
    Space   @ 26  +10                ->36
    R.Data  @ 36  +36                ->72
    Space   @ 8   +8                 ->78
    Height : 10 + 16 + 10 + 36 + 8 = 78
*/

type InventoryItems = Container<Button<Container>>

const COLUMNS = 10
const MIN_ROWS = 8
const RECIPE_HEIGHT = 78

/** The names of the items to show in a group, by row: each subgroup starts a new one */
function getRows(group: InventoryLayoutGroup, itemsFilter?: string[]): string[][] {
    // Make creative entities available only in the main inventory
    if (group.name === 'creative' && itemsFilter !== undefined) return []

    const isShown = (name: string): boolean => {
        if (itemsFilter !== undefined) return itemsFilter.includes(name)
        const itemData = FD.items[name]
        if (!itemData) return false
        // needed for robots/trains/cars
        if (itemData.place_result) return !!FD.entities[itemData.place_result]
        return !!itemData.place_as_tile
    }

    const rows: string[][] = []
    for (const subgroup of group.subgroups) {
        const names = subgroup.items.map(item => item.name).filter(isShown)
        for (let i = 0; i < names.length; i += COLUMNS) rows.push(names.slice(i, i + COLUMNS))
    }
    return rows
}

/** Height of the dialog with the biggest group in it */
function getHeight(itemsFilter?: string[]): number {
    const rows = FD.inventoryLayout.map(group => getRows(group, itemsFilter).length)
    return 126 + Math.max(MIN_ROWS, ...rows) * 38 + 12
}

/** Inventory Dialog - Displayed to the user if there is a need to select an item */
export class InventoryDialog extends Dialog {
    /** Container for Inventory Group Buttons */
    private readonly m_InventoryGroups: Container<Button<InventoryItems>>

    /** Container for Inventory Group Items */
    private readonly m_InventoryItems: Container<InventoryItems>

    /** Text for Recipe Tooltip */
    private readonly m_RecipeLabel: Text

    /** Container for Recipe Tooltip */
    private readonly m_RecipeContainer: Container

    /** Hovered item for item pointerout check */
    private m_hoveredItem: string

    public constructor(
        title = 'Inventory',
        itemsFilter?: string[],
        selectedCallBack?: (selectedItem: string) => void
    ) {
        super(404, getHeight(itemsFilter), title)

        this.m_InventoryGroups = new Container()
        this.m_InventoryGroups.position.set(12, 46)
        this.addChild(this.m_InventoryGroups)

        this.m_InventoryItems = new Container()
        this.m_InventoryItems.position.set(12, 126)
        this.addChild(this.m_InventoryItems)

        let groupIndex = 0
        for (const group of FD.inventoryLayout) {
            const inventoryGroupItems = new Container<Button<Container>>()

            for (const [rowIndex, row] of getRows(group, itemsFilter).entries()) {
                for (const [colIndex, name] of row.entries()) {
                    const button = new Button<Container>(36, 36)
                    button.position.set(colIndex * 38, rowIndex * 38)
                    button.content = F.CreateIcon(name)
                    button.on('pointerdown', e => {
                        e.stopPropagation()
                        if (e.button === 0) {
                            selectedCallBack(name)
                            this.close()
                        }
                    })
                    button.on('pointerover', () => {
                        this.m_hoveredItem = name
                        this.updateRecipeVisualization(name)
                    })
                    button.on('pointerout', () => {
                        // we have to check this because pointerout can fire after pointerover
                        if (this.m_hoveredItem === name) {
                            this.m_hoveredItem = undefined
                            this.updateRecipeVisualization(undefined)
                        }
                    })

                    inventoryGroupItems.addChild(button)
                }
            }

            if (inventoryGroupItems.children.length > 0) {
                inventoryGroupItems.visible = groupIndex === 0
                this.m_InventoryItems.addChild(inventoryGroupItems)

                const button = new Button<Container<Button<Container>>>(68, 68, 3)
                button.active = groupIndex === 0
                button.position.set(groupIndex * 70, 0)
                button.content = F.CreateIcon(group.name, group.name === 'creative' ? 32 : 64)
                button.data = inventoryGroupItems
                button.on('pointerdown', e => {
                    e.stopPropagation()
                    if (e.button === 0) {
                        if (!button.active) {
                            for (const inventoryGroup of this.m_InventoryGroups.children) {
                                inventoryGroup.active = inventoryGroup === button
                            }
                        }
                        const buttonData = button.data
                        if (!buttonData.visible) {
                            for (const inventoryGroupItems of this.m_InventoryItems.children) {
                                inventoryGroupItems.visible = inventoryGroupItems === buttonData
                                inventoryGroupItems.interactiveChildren =
                                    inventoryGroupItems === buttonData
                            }
                        }
                    }
                })

                this.m_InventoryGroups.addChild(button)

                groupIndex += 1
            }
        }

        const recipePanel = new Container()
        recipePanel.position.set(0, this.height)
        // The recipe is shown on hover, which touch screens don't have
        recipePanel.visible = !this.touch
        this.addChild(recipePanel)

        const recipeBackground = F.DrawRectangle(
            404,
            RECIPE_HEIGHT,
            colors.dialog.background.color,
            colors.dialog.background.alpha,
            colors.dialog.background.border
        )
        recipeBackground.position.set(0, 0)
        recipePanel.addChild(recipeBackground)

        this.m_RecipeLabel = new Text({ text: '', style: styles.dialog.label })
        this.m_RecipeLabel.position.set(12, 10)
        recipePanel.addChild(this.m_RecipeLabel)

        this.m_RecipeContainer = new Container()
        this.m_RecipeContainer.position.set(12, 36)
        recipePanel.addChild(this.m_RecipeContainer)
    }

    /** Override automatically set position of dialog due to additional area for recipe */
    /** Created for touch input: the hover-only recipe panel is left out */
    private get touch(): boolean {
        return isTouchInput()
    }

    protected override setPosition(): void {
        this.fitInArea(this.width, this.height + (this.touch ? 0 : RECIPE_HEIGHT))
    }

    /** Update recipe visualization */
    private updateRecipeVisualization(recipeName?: string): void {
        // Update Recipe Label
        this.m_RecipeLabel.text = ''

        // Update Recipe Container
        this.m_RecipeContainer.removeChildren()

        if (recipeName === undefined) return

        const item = FD.items[recipeName]
        if (item && item.subgroup === 'creative') {
            this.m_RecipeLabel.text = `[CREATIVE] - ${item.localised_name}`
        }

        const recipe = FD.recipes[recipeName]
        if (recipe === undefined) return
        this.m_RecipeLabel.text = recipe.localised_name

        F.CreateRecipe(
            this.m_RecipeContainer,
            0,
            0,
            recipe.ingredients,
            recipe.results,
            recipe.energy_required
        )
    }
}
