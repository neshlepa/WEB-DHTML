package com.planfood.backend.controller;

import com.planfood.backend.dto.MealPlanCellDto;
import com.planfood.backend.dto.MealPlanSaveRequestDto;
import com.planfood.backend.dto.RecipeCardDto;
import com.planfood.backend.dto.ShoppingListDto;
import com.planfood.backend.dto.SuggestRecipeRequestDto;
import com.planfood.backend.service.MealPlanService;
import com.planfood.backend.service.PdfExportService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.security.Principal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MealPlanControllerTest {

    @Mock MealPlanService mealPlanService;
    @Mock PdfExportService pdfExportService;
    @InjectMocks MealPlanController controller;

    private final Principal principal = () -> "u@mail.ru";

    @Test
    @DisplayName("GET /api/meal-plans: без авторизации → 401")
    void getMealPlan_unauthorized_returns401() {
        ResponseEntity<?> resp = controller.getMealPlan(null);
        assertEquals(401, resp.getStatusCode().value());
        verifyNoInteractions(mealPlanService);
    }

    @Test
    @DisplayName("GET /api/meal-plans: авторизован → 200 и список ячеек")
    void getMealPlan_authorized_returns200() {
        List<MealPlanCellDto> cells = List.of(new MealPlanCellDto());
        when(mealPlanService.getCurrentPlan("u@mail.ru")).thenReturn(cells);

        ResponseEntity<?> resp = controller.getMealPlan(principal);

        assertEquals(200, resp.getStatusCode().value());
        assertSame(cells, resp.getBody());
    }

    @Test
    @DisplayName("POST /api/meal-plans: успех → 200, ошибка сервиса → 400, без токена → 401")
    void saveMealPlan_cases() {
        MealPlanSaveRequestDto req = new MealPlanSaveRequestDto();

        assertEquals(401, controller.saveMealPlan(req, null).getStatusCode().value());

        ResponseEntity<?> okResp = controller.saveMealPlan(req, principal);
        assertEquals(200, okResp.getStatusCode().value());
        verify(mealPlanService).saveMealPlan("u@mail.ru", req);

        doThrow(new RuntimeException("Рецепт не найден"))
                .when(mealPlanService).saveMealPlan(eq("u@mail.ru"), any());
        ResponseEntity<?> errResp = controller.saveMealPlan(req, principal);
        assertEquals(400, errResp.getStatusCode().value());
        assertEquals("Рецепт не найден", errResp.getBody());
    }

    @Test
    @DisplayName("DELETE /api/meal-plans: без токена → 401, успех → 200, ошибка → 500")
    void deleteMealPlan_cases() {
        assertEquals(401, controller.deleteMealPlan(null).getStatusCode().value());

        assertEquals(200, controller.deleteMealPlan(principal).getStatusCode().value());
        verify(mealPlanService).deleteCurrentPlan("u@mail.ru");

        doThrow(new RuntimeException("DB down")).when(mealPlanService).deleteCurrentPlan("u@mail.ru");
        assertEquals(500, controller.deleteMealPlan(principal).getStatusCode().value());
    }

    @Test
    @DisplayName("POST /api/meal-plans/suggest: без токена → 401, успех → 200, ошибка → 400")
    void suggestRecipe_cases() {
        SuggestRecipeRequestDto req = new SuggestRecipeRequestDto();
        RecipeCardDto card = new RecipeCardDto();

        assertEquals(401, controller.suggestRecipe(req, null).getStatusCode().value());

        when(mealPlanService.suggestRecipe("u@mail.ru", req)).thenReturn(card);
        ResponseEntity<?> okResp = controller.suggestRecipe(req, principal);
        assertEquals(200, okResp.getStatusCode().value());
        assertSame(card, okResp.getBody());

        when(mealPlanService.suggestRecipe("u@mail.ru", req)).thenThrow(new RuntimeException("Нет рецептов"));
        assertEquals(400, controller.suggestRecipe(req, principal).getStatusCode().value());
    }

    @Test
    @DisplayName("GET /api/meal-plans/shopping-list: без токена → 401, успех → 200, ошибка → 500")
    void getShoppingList_cases() {
        assertEquals(401, controller.getShoppingList(null).getStatusCode().value());

        ShoppingListDto dto = new ShoppingListDto(List.of(), 0.0);
        when(mealPlanService.getShoppingList("u@mail.ru")).thenReturn(dto);
        ResponseEntity<?> okResp = controller.getShoppingList(principal);
        assertEquals(200, okResp.getStatusCode().value());
        assertSame(dto, okResp.getBody());

        when(mealPlanService.getShoppingList("u@mail.ru")).thenThrow(new RuntimeException("Ошибка"));
        assertEquals(500, controller.getShoppingList(principal).getStatusCode().value());
    }

    @Test
    @DisplayName("GET /api/meal-plans/export/pdf: без токена → 401, успех → 200 application/pdf, ошибка → 500")
    void exportMealPlanPdf_cases() throws Exception {
        assertEquals(401, controller.exportMealPlanPdf(null).getStatusCode().value());

        byte[] pdf = new byte[]{1, 2, 3};
        when(mealPlanService.getCurrentPlan("u@mail.ru")).thenReturn(List.of());
        when(pdfExportService.generateMealPlanPdf(List.of())).thenReturn(pdf);

        ResponseEntity<?> okResp = controller.exportMealPlanPdf(principal);
        assertEquals(200, okResp.getStatusCode().value());
        assertEquals(MediaType.APPLICATION_PDF, okResp.getHeaders().getContentType());
        assertArrayEquals(pdf, (byte[]) okResp.getBody());

        when(pdfExportService.generateMealPlanPdf(any())).thenThrow(new RuntimeException("PDF fail"));
        assertEquals(500, controller.exportMealPlanPdf(principal).getStatusCode().value());
    }

    @Test
    @DisplayName("GET /api/meal-plans/shopping-list/export/pdf: без токена → 401, успех → 200 application/pdf, ошибка → 500")
    void exportShoppingListPdf_cases() throws Exception {
        assertEquals(401, controller.exportShoppingListPdf(null).getStatusCode().value());

        ShoppingListDto dto = new ShoppingListDto(List.of(), 0.0);
        byte[] pdf = new byte[]{4, 5, 6};
        when(mealPlanService.getShoppingList("u@mail.ru")).thenReturn(dto);
        when(pdfExportService.generateShoppingListPdf(dto)).thenReturn(pdf);

        ResponseEntity<?> okResp = controller.exportShoppingListPdf(principal);
        assertEquals(200, okResp.getStatusCode().value());
        assertEquals(MediaType.APPLICATION_PDF, okResp.getHeaders().getContentType());
        assertArrayEquals(pdf, (byte[]) okResp.getBody());

        when(pdfExportService.generateShoppingListPdf(any())).thenThrow(new RuntimeException("PDF fail"));
        assertEquals(500, controller.exportShoppingListPdf(principal).getStatusCode().value());
    }
}