<script setup>
defineProps({ categories: Array, selected: String });
defineEmits(["select"]);
</script>

<template>
  <div class="filters" role="group" aria-label="按分类筛选">
    <button
      v-for="category in categories"
      :key="category"
      :class="{ selected: category === selected }"
      :aria-pressed="category === selected"
      @click="$emit('select', category)"
    >{{ category }}</button>
  </div>
</template>
