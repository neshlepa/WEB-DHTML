package com.planfood.backend.service;

import com.planfood.backend.dto.*;
import com.planfood.backend.entity.*;
import com.planfood.backend.repository.MealPlanRepository;
import com.planfood.backend.repository.RecipeIngredientRepository;
import com.planfood.backend.repository.RecipeRepository;
import com.planfood.backend.repository.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class MealPlanServiceTest {

    @Mock MealPlanRepository mealPlanRepository;
    @Mock RecipeService recipeService;
    @Mock UserRepository userRepository;
    @Mock RecipeRepository recipeRepository;
    @Mock RecipeIngredientRepository recipeIngredientRepository;
    @InjectMocks MealPlanService mealPlanService;

    private User user(String email, Set<Allergen> allergens, Set<DietaryPreference> prefs) {
        User u = new User();
        u.setId(1L);
        u.setEmail(email);
        u.setAllergens(allergens);
        u.setPreferences(prefs);
        return u;
    }

    private Recipe recipe(long id, String name) {
        Recipe r = new Recipe();
        r.setId(id);
        r.setName(name);
        r.setMealTypes(new HashSet<>());
        r.setAllergens(new HashSet<>());
        r.setPreferences(new HashSet<>());
        return r;
    }

    private RecipeCardDto card(long id, String name) {
        RecipeCardDto dto = new RecipeCardDto();
        dto.setId(id);
        dto.setName(name);
        return dto;
    }

    @Test
    @DisplayName("getCurrentPlan: возвращает ячейки плана с карточками рецептов")
    void getCurrentPlan_returnsMappedCells() {
        Recipe r1 = recipe(10L, "Овсянка");
        MealPlan entity = new MealPlan();
        entity.setDayNumber(1);
        entity.setMealType(MealType.BREAKFAST);
        entity.setRecipe(r1);

        when(mealPlanRepository.findByUserEmail("u@mail.ru")).thenReturn(List.of(entity));
        when(recipeService.mapToRecipeCardDto(r1)).thenReturn(card(10L, "Овсянка"));

        List<MealPlanCellDto> result = mealPlanService.getCurrentPlan("u@mail.ru");

        assertEquals(1, result.size());
        assertEquals(1, result.get(0).getDayNumber());
        assertEquals(MealType.BREAKFAST, result.get(0).getMealType());
        assertEquals("Овсянка", result.get(0).getRecipe().getName());
    }

    @Test
    @DisplayName("getCurrentPlan: если план пуст — возвращает пустой список")
    void getCurrentPlan_emptyPlan_returnsEmptyList() {
        when(mealPlanRepository.findByUserEmail("u@mail.ru")).thenReturn(List.of());

        assertTrue(mealPlanService.getCurrentPlan("u@mail.ru").isEmpty());
    }

    @Test
    @DisplayName("saveMealPlan: удаляет старый план и сохраняет новые ячейки")
    void saveMealPlan_replacesPlanAndSavesCells() {
        User u = user("u@mail.ru", Set.of(), Set.of());
        Recipe r1 = recipe(1L, "Блюдо 1");
        Recipe r2 = recipe(2L, "Блюдо 2");

        MealPlanSaveRequestDto.CellDto c1 = new MealPlanSaveRequestDto.CellDto();
        c1.setDayNumber(1);
        c1.setMealType(MealType.BREAKFAST);
        c1.setRecipeId(1L);

        MealPlanSaveRequestDto.CellDto c2 = new MealPlanSaveRequestDto.CellDto();
        c2.setDayNumber(1);
        c2.setMealType(MealType.DINNER);
        c2.setRecipeId(2L);

        MealPlanSaveRequestDto req = new MealPlanSaveRequestDto();
        req.setCells(List.of(c1, c2));

        when(userRepository.findByEmail("u@mail.ru")).thenReturn(Optional.of(u));
        when(recipeRepository.findById(1L)).thenReturn(Optional.of(r1));
        when(recipeRepository.findById(2L)).thenReturn(Optional.of(r2));

        mealPlanService.saveMealPlan("u@mail.ru", req);

        verify(mealPlanRepository).deleteByUserEmail("u@mail.ru");
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<MealPlan>> captor = ArgumentCaptor.forClass(List.class);
        verify(mealPlanRepository).saveAll(captor.capture());
        assertEquals(2, captor.getValue().size());
        assertEquals(u, captor.getValue().get(0).getUser());
        assertEquals(r1, captor.getValue().get(0).getRecipe());
    }

    @Test
    @DisplayName("saveMealPlan: пустой список ячеек очищает план и не вызывает saveAll")
    void saveMealPlan_emptyCells_clearsPlanWithoutSaveAll() {
        User u = user("u@mail.ru", Set.of(), Set.of());
        MealPlanSaveRequestDto req = new MealPlanSaveRequestDto();
        req.setCells(List.of());

        when(userRepository.findByEmail("u@mail.ru")).thenReturn(Optional.of(u));

        mealPlanService.saveMealPlan("u@mail.ru", req);

        verify(mealPlanRepository).deleteByUserEmail("u@mail.ru");
        verify(mealPlanRepository, never()).saveAll(anyList());
    }

    @Test
    @DisplayName("saveMealPlan: несуществующий recipeId → выбрасывает RuntimeException")
    void saveMealPlan_unknownRecipe_throws() {
        User u = user("u@mail.ru", Set.of(), Set.of());
        MealPlanSaveRequestDto.CellDto c1 = new MealPlanSaveRequestDto.CellDto();
        c1.setDayNumber(1);
        c1.setMealType(MealType.LUNCH);
        c1.setRecipeId(999L);

        MealPlanSaveRequestDto req = new MealPlanSaveRequestDto();
        req.setCells(List.of(c1));

        when(userRepository.findByEmail("u@mail.ru")).thenReturn(Optional.of(u));
        when(recipeRepository.findById(999L)).thenReturn(Optional.empty());

        RuntimeException ex = assertThrows(RuntimeException.class,
                () -> mealPlanService.saveMealPlan("u@mail.ru", req));
        assertTrue(ex.getMessage().contains("999"));
    }

    @Test
    @DisplayName("deleteCurrentPlan: вызывает deleteByUserEmail")
    void deleteCurrentPlan_callsRepository() {
        mealPlanService.deleteCurrentPlan("u@mail.ru");
        verify(mealPlanRepository).deleteByUserEmail("u@mail.ru");
    }

    @Test
    @DisplayName("suggestRecipe: фильтрует по mealType, skippedRecipeIds, аллергенам и учитывает предпочтения")
    void suggestRecipe_filtersAndPrefersMatchingPreferences() {
        User u = user("u@mail.ru", Set.of(Allergen.LACTOSE), Set.of(DietaryPreference.VEGAN));

        Recipe skipped = recipe(1L, "Пропущенный");
        skipped.setMealTypes(Set.of(MealType.BREAKFAST));

        Recipe allergic = recipe(2L, "С молоком");
        allergic.setMealTypes(Set.of(MealType.BREAKFAST));
        allergic.setAllergens(Set.of(Allergen.LACTOSE));

        Recipe veganMatch = recipe(3L, "Веганский завтрак");
        veganMatch.setMealTypes(Set.of(MealType.BREAKFAST));
        veganMatch.setPreferences(Set.of(DietaryPreference.VEGAN));

        SuggestRecipeRequestDto req = new SuggestRecipeRequestDto();
        req.setMealType(MealType.BREAKFAST);
        req.setSkippedRecipeIds(List.of(1L));

        when(userRepository.findByEmail("u@mail.ru")).thenReturn(Optional.of(u));
        when(recipeRepository.findAll()).thenReturn(List.of(skipped, allergic, veganMatch));
        when(recipeService.mapToRecipeCardDto(veganMatch)).thenReturn(card(3L, "Веганский завтрак"));

        RecipeCardDto result = mealPlanService.suggestRecipe("u@mail.ru", req);

        assertEquals(3L, result.getId());
        assertEquals("Веганский завтрак", result.getName());
    }

    @Test
    @DisplayName("suggestRecipe: если подходящих рецептов не осталось → RuntimeException")
    void suggestRecipe_noCandidates_throws() {
        User u = user("u@mail.ru", Set.of(), Set.of());
        Recipe r1 = recipe(1L, "Единственный");
        r1.setMealTypes(Set.of(MealType.DINNER));

        SuggestRecipeRequestDto req = new SuggestRecipeRequestDto();
        req.setMealType(MealType.BREAKFAST);

        when(userRepository.findByEmail("u@mail.ru")).thenReturn(Optional.of(u));
        when(recipeRepository.findAll()).thenReturn(List.of(r1));

        assertThrows(RuntimeException.class, () -> mealPlanService.suggestRecipe("u@mail.ru", req));
    }

    @Test
    @DisplayName("getShoppingList: пустой план → пустой список и цена 0.0")
    void getShoppingList_emptyPlan_returnsZeroTotal() {
        when(mealPlanRepository.findByUserEmail("u@mail.ru")).thenReturn(List.of());

        ShoppingListDto dto = mealPlanService.getShoppingList("u@mail.ru");

        assertTrue(dto.getItems().isEmpty());
        assertEquals(0.0, dto.getTotalPrice());
    }

    @Test
    @DisplayName("getShoppingList: суммирует граммовки одинаковых ингредиентов и считает цену")
    void getShoppingList_aggregatesIngredientsAndPrice() {
        Recipe r1 = recipe(1L, "Р1");
        Recipe r2 = recipe(2L, "Р2");

        MealPlan p1 = new MealPlan();
        p1.setRecipe(r1);
        MealPlan p2 = new MealPlan();
        p2.setRecipe(r2);

        Ingredient rice = new Ingredient();
        rice.setId(100L);
        rice.setName("Рис");
        rice.setBasePrice(50.0); // 50 руб за 100 г

        RecipeIngredient ri1 = new RecipeIngredient();
        ri1.setIngredient(rice);
        ri1.setAmountGrams(150); // 75.0 руб

        RecipeIngredient ri2 = new RecipeIngredient();
        ri2.setIngredient(rice);
        ri2.setAmountGrams(50);  // 25.0 руб

        when(mealPlanRepository.findByUserEmail("u@mail.ru")).thenReturn(List.of(p1, p2));
        when(recipeIngredientRepository.findByRecipeId(1L)).thenReturn(List.of(ri1));
        when(recipeIngredientRepository.findByRecipeId(2L)).thenReturn(List.of(ri2));

        ShoppingListDto dto = mealPlanService.getShoppingList("u@mail.ru");

        assertEquals(1, dto.getItems().size());
        assertEquals("Рис", dto.getItems().get(0).getIngredientName());
        assertEquals(200, dto.getItems().get(0).getTotalGrams());
        assertEquals(100.0, dto.getItems().get(0).getEstimatedPrice());
        assertEquals(100.0, dto.getTotalPrice());
    }
}