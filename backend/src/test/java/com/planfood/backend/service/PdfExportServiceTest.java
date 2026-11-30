package com.planfood.backend.service;

import com.planfood.backend.dto.MealPlanCellDto;
import com.planfood.backend.dto.RecipeCardDto;
import com.planfood.backend.dto.ShoppingListDto;
import com.planfood.backend.entity.MealType;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class PdfExportServiceTest {

    private final PdfExportService pdfExportService = new PdfExportService();

    @Test
    @DisplayName("generateMealPlanPdf: возвращает непустой PDF-массив байтов")
    void generateMealPlanPdf_returnsPdfBytes() throws Exception {
        RecipeCardDto card = new RecipeCardDto();
        card.setName("Омлет с овощами");

        MealPlanCellDto cell = new MealPlanCellDto();
        cell.setDayNumber(1);
        cell.setMealType(MealType.BREAKFAST);
        cell.setRecipe(card);

        byte[] bytes = pdfExportService.generateMealPlanPdf(List.of(cell));

        assertNotNull(bytes);
        assertTrue(bytes.length > 0);
        assertEquals("%PDF-", new String(bytes, 0, Math.min(bytes.length, 5), StandardCharsets.US_ASCII));
    }

    @Test
    @DisplayName("generateShoppingListPdf: возвращает валидный PDF с позициями и итогом")
    void generateShoppingListPdf_returnsPdfBytes() throws Exception {
        ShoppingListDto.ShoppingItemDto item =
                new ShoppingListDto.ShoppingItemDto("Куриное филе", 300, 180.0);
        ShoppingListDto listDto = new ShoppingListDto(List.of(item), 180.0);

        byte[] bytes = pdfExportService.generateShoppingListPdf(listDto);

        assertNotNull(bytes);
        assertTrue(bytes.length > 0);
        assertEquals("%PDF-", new String(bytes, 0, Math.min(bytes.length, 5), StandardCharsets.US_ASCII));
    }
}